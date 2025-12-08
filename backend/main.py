# main.py
import os
from dotenv import load_dotenv
load_dotenv()   # loads .env into environment
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"), override=True)

import requests
from typing import Optional, List, Dict, Any
import random
import string
import smtplib
from email.message import EmailMessage
from datetime import datetime, timedelta
from collections import defaultdict

from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from passlib.context import CryptContext
from fastapi import Path


# Adjust imports below if your project layout differs
from . import models, schemas
from .database import SessionLocal, engine

# ------------------------------
# DB, FastAPI and CORS setup
# ------------------------------
# ✅ Create DB tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI()

# ✅ Allow frontend to connect (adjust origins as needed)
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173"
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

# ✅ Database dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ------------------------------
# OTP / Email helpers (kept as-is)
# ------------------------------
OTP_EXPIRY_MINUTES = 5

def _generate_otp(length=6):
    """Generate numeric OTP."""
    return ''.join(random.choices(string.digits, k=length))

def _send_email(to_email: str, subject: str, body: str):
    """Send OTP email securely."""
    SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER")
    SMTP_PASS = os.getenv("SMTP_PASS")
    FROM_EMAIL = os.getenv("FROM_EMAIL", SMTP_USER)

    if not (SMTP_HOST and SMTP_USER and SMTP_PASS):
        raise RuntimeError("❌ SMTP credentials missing in environment variables")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body)

    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as smtp:
        smtp.starttls()
        smtp.login(SMTP_USER, SMTP_PASS)
        smtp.send_message(msg)

# ------------------------------
# User registration / login
# ------------------------------
@app.post("/register", status_code=status.HTTP_201_CREATED)
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
    # Validate password length
    if len(user.password.encode("utf-8")) > 72:
        raise HTTPException(status_code=400, detail="Password too long (max 72 bytes)")

    hashed_pw = pwd_context.hash(user.password)
    new_user = models.User(username=user.username, password=hashed_pw, email=user.email)
    db.add(new_user)
    try:
        db.commit()
        db.refresh(new_user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Username or email already exists")

    return {"message": "✅ User registered successfully", "email": new_user.email}

@app.post("/login")
def login(user: schemas.UserLogin, db: Session = Depends(get_db)):
    db_user = db.query(models.User).filter(models.User.username == user.username).first()

    if not db_user or not pwd_context.verify(user.password, db_user.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    return {"user": db_user.username}

@app.get("/users", status_code=200)
def get_all_users(db: Session = Depends(get_db)):
    users = db.query(models.User).all()

    # Never return password hashes
    result = [
        {
            "id": u.id,
            "username": u.username,
            "email": u.email,
        }
        for u in users
    ]

    return {"users": result}

@app.delete("/users/{username}", status_code=200)
def delete_user(
    username: str = Path(..., description="Username to delete"),
    db: Session = Depends(get_db)
):
    # Find user
    user_obj = db.query(models.User).filter(models.User.username == username).first()

    if not user_obj:
        raise HTTPException(status_code=404, detail="User not found")

    # Delete user
    db.delete(user_obj)
    db.commit()

    return {"message": f"User '{username}' deleted successfully"}


# ------------------------------
# Zabbix configuration from env
# ------------------------------
ZABBIX_URL = os.getenv("ZABBIX_URL")
ZABBIX_USER = os.getenv("ZABBIX_USER")
ZABBIX_PASS = os.getenv("ZABBIX_PASS")

# ------------------------------
# Generic Zabbix helpers
# ------------------------------
def _zabbix_rpc(method: str, params: Dict[str, Any], auth: str, req_id: int = 1) -> Dict[str, Any]:
    """
    Utility wrapper to call Zabbix JSON-RPC (host.create, item.get, host.get, etc).
    Returns parsed JSON response (dict). Raises HTTPException on transport errors.
    """
    payload = {"jsonrpc": "2.0", "method": method, "params": params, "auth": auth, "id": req_id}
    headers = {"Content-Type": "application/json"}
    try:
        r = requests.post(ZABBIX_URL, json=payload, headers=headers, timeout=30)
        r.raise_for_status()
        return r.json()
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Failed to contact Zabbix: {str(e)}")

def _get_field_ci(obj: Dict[str, Any], *names: str) -> Optional[Any]:
    """
    Return first non-None field value for any of the names provided, case-insensitive.
    Example: _get_field_ci(h, "Hostname", "host") will return whichever exists.
    """
    if not isinstance(obj, dict):
        return None
    lowered = {k.lower(): v for k, v in obj.items()}
    for n in names:
        v = lowered.get(n.lower())
        if v is not None:
            return v
    return None

# ------------------------------
# Zabbix login (accept optional creds)
# ------------------------------
def _zabbix_login(username: Optional[str] = None, password: Optional[str] = None) -> str:
    """
    Login to Zabbix. If username/password provided, use them, else fall back to env ZABBIX_USER/ZABBIX_PASS.
    Returns: auth token (string) on success, or raises HTTPException on error.
    """
    user = username or ZABBIX_USER
    pwd = password or ZABBIX_PASS

    if not (ZABBIX_URL and user and pwd):
        raise HTTPException(status_code=500, detail="Zabbix URL/credentials not configured (ZABBIX_URL/ZABBIX_USER/ZABBIX_PASS)")

    payload = {
        "jsonrpc": "2.0",
        "method": "user.login",
        "params": {
            "username": user,
            "password": pwd
        },
        "id": 1
    }
    headers = {"Content-Type": "application/json"}
    try:
        r = requests.post(ZABBIX_URL, json=payload, headers=headers, timeout=15)
        r.raise_for_status()
        data = r.json()
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Failed to contact Zabbix: {e}")

    if data.get("error"):
        raise HTTPException(status_code=401, detail=f"Zabbix login error: {data['error']}")

    auth = data.get("result")
    if not auth:
        raise HTTPException(status_code=502, detail="Zabbix login returned no auth token")
    return auth

def _zabbix_host_exists(auth: str, hostname: str) -> bool:
    """
    Return True if a host with the exact hostname exists in Zabbix.
    """
    params = {
        "output": ["hostid", "host"],
        "filter": {"host": [hostname]},
    }
    payload = {"jsonrpc": "2.0", "method": "host.get", "params": params, "auth": auth, "id": 10}
    try:
        r = requests.post(ZABBIX_URL, json=payload, timeout=15)
        r.raise_for_status()
        res = r.json()
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Failed to check existing hosts: {e}")
    if res.get("error"):
        raise HTTPException(status_code=502, detail=f"Zabbix host.get error: {res['error']}")
    return bool(res.get("result"))

# ------------------------------
# Helper mappings & constants
# ------------------------------
INTERFACE_TYPE_MAP: Dict[str, int] = {
    "Agent": 1,
    "SNMP": 2,
    "IPMI": 3,
    "JMX": 4,
}

DEFAULT_PORTS: Dict[str, int] = {
    "Agent": 10050,
    "SNMP": 161,
    "JMX": 12345,
    "IPMI": 623,
}

# Zabbix monitored_by mapping (Zabbix semantics)
# 0 = Zabbix server, 1 = Proxy, 2 = Proxy group
MONITORED_BY_MAP: Dict[str, int] = {
    "server": 0,
    "proxy": 1,
    "proxy group": 2,
    "proxy_group": 2,
    "proxygroup": 2,
}

# Provided proxy name -> id mappings (from your request)
PROXY_NAME_TO_ID: Dict[str, str] = {
    "MTAASCHNPROXY01": "10850",
    "MTAASCHNPROXY02": "10852",
    "MTAASNJPRX02": "11079",
    "MTAASNJPRX01": "11080",
    "MTAASAZUPRX01": "11104",
    "NJNEWPROXY01": "11182",
}
# make all keys uppercase!
PROXY_NAME_TO_ID = {k.upper(): v for k, v in PROXY_NAME_TO_ID.items()}

PROXY_GROUP_NAME_TO_ID: Dict[str, str] = {
    "NJ_PROXY": "1",
    "CH_PROXY": "2",
}

# ------------------------------
# Unsupported items endpoint (kept/optimized)
# ------------------------------
def _get_hostgroup_id_search(auth: str, group_name: str) -> List[str]:
    payload = {
        "jsonrpc": "2.0",
        "method": "hostgroup.get",
        "params": {
            "output": "extend",
            "search": {"name": group_name},   # e.g. "MTAAS/"
            "startSearch": True               # does a LIKE "group_name%"
        },
        "auth": auth,
        "id": 2
    }
    r = requests.post(ZABBIX_URL, json=payload, timeout=15)
    r.raise_for_status()
    res = r.json().get("result", [])
    return [g["groupid"] for g in res] if res else []

def _get_hosts(auth: str, group_id: Optional[str] = None, host_name: Optional[str] = None) -> List[Dict[str, Any]]:
    """
    If group_id provided -> hosts in that group.
    If group_id is None -> return all hosts (optionally filtered by host_name).
    """
    params: Dict[str, Any] = {
        "output": ["hostid", "host", "name"],
    }
    if group_id:
        params["groupids"] = group_id
    if host_name:
        params["filter"] = {"host": [host_name]}

    payload = {"jsonrpc": "2.0", "method": "host.get", "params": params, "auth": auth, "id": 3}
    r = requests.post(ZABBIX_URL, json=payload, timeout=30)
    r.raise_for_status()
    return r.json().get("result", [])

def _get_items_for_hostids(auth: str, host_ids: List[str]) -> List[Dict[str, Any]]:
    """
    Bulk fetch items for given host IDs that are in unsupported state (state=1).
    Returns item objects including their 'hosts' info.
    """
    if not host_ids:
        return []

    payload = {
        "jsonrpc": "2.0",
        "method": "item.get",
        "params": {
            "hostids": host_ids,
            "output": ["name", "key_", "type", "error"],
            "filter": {"state": 1, "status": 0},
            "selectHosts": ["hostid", "host", "name"],
            "limit": 10000
        },
        "auth": auth,
        "id": 4
    }
    r = requests.post(ZABBIX_URL, json=payload, timeout=60)
    r.raise_for_status()
    return r.json().get("result", [])

@app.get("/unsupported-items")
def unsupported_items(
    hostgroup: Optional[str] = None,
    hostname: Optional[str] = None
):
    """
    Query Zabbix and return unsupported items.
    - hostgroup (optional): if provided, only hosts in this group are searched
    - hostname (optional) : if provided, only hosts matching this name are searched
    """
    try:
        auth = _zabbix_login()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Zabbix auth failed: {str(e)}")

    group_id = None
    if hostgroup and hostgroup.strip():
        group_id = _get_hostgroup_id_search(auth, hostgroup.strip())
        if not group_id:
            return {"message": f"Hostgroup '{hostgroup}' not found", "data": []}

    hosts = _get_hosts(auth, group_id, hostname.strip() if hostname and hostname.strip() else None)
    if not hosts:
        return {"message": "No hosts found for the provided filters", "data": []}

    hostid_list = [h.get("hostid") for h in hosts if h.get("hostid")]
    host_map: Dict[str, Dict[str, Any]] = {h.get("hostid"): h for h in hosts if h.get("hostid")}

    try:
        items = _get_items_for_hostids(auth, hostid_list)
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch items from Zabbix: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error fetching items: {e}")

    grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for it in items:
        for h in it.get("hosts", []) or []:
            hid = h.get("hostid")
            if not hid:
                continue
            grouped[hid].append({
                "hostname": h.get("host") or "",
                "name": it.get("name") or "",
                "key": it.get("key_") or "",
                "type": it.get("type"),
                "error": it.get("error") or ""
            })

    results: List[Dict[str, Any]] = []
    for h in hosts:
        hid = h.get("hostid")
        items_for_host = grouped.get(hid, [])
        if items_for_host:
            results.append({
                "hostid": hid,
                "host": h.get("host"),
                "name": h.get("name"),
                "unsupported_items": items_for_host
            })

    if not results:
        return {"message": "No unsupported items found for given filters", "data": []}

    return {"data": results}

# ------------------------------
# Host creation endpoint
# ------------------------------
@app.post("/hosts/create")
def create_hosts(payload: Dict[str, Any]):
    """
    Accepts JSON:
      {
        "hosts": [ { Hostname, IP, TemplateID, Hostgroup, ProxyID, ProxyGroupID, Type, Port, MonitoredBy }, ... ],
        "credentials": { "username": "...", "password": "..." }  # optional - if provided will be used to login to Zabbix
      }

    Returns:
      { "results": [ { "host": "...", "ok": bool, "result" | "error": ... }, ... ] }
    """
    # basic validation
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid request body")

    hosts = payload.get("hosts")
    if not hosts or not isinstance(hosts, list):
        raise HTTPException(status_code=400, detail="Request must include a 'hosts' array")

    creds = payload.get("credentials", {}) or {}
    provided_user = creds.get("username")
    provided_pass = creds.get("password")

    # Use provided credentials to login, else fall back to env
    try:
        auth = _zabbix_login(provided_user, provided_pass)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Zabbix login failed: {e}")

    results: List[Dict[str, Any]] = []

    for idx, h in enumerate(hosts, start=1):
        # read fields case-insensitively
        hostname = _get_field_ci(h, "Hostname", "host", "hostname")
        ip = _get_field_ci(h, "IP", "ip")
        hostgroup = _get_field_ci(h, "Hostgroup", "groupid", "group")  # frontend may send groupid directly
        templateid = _get_field_ci(h, "TemplateID", "templateid")
        proxyid = _get_field_ci(h, "ProxyID", "proxyid")
        proxy_groupid = _get_field_ci(h, "ProxyGroupID", "proxy_groupid", "proxygroup", "proxy_group")
        host_type = h.get("Type") or h.get("type") or "Agent"
        port_val = str(h.get("Port") or DEFAULT_PORTS.get(host_type, DEFAULT_PORTS.get("Agent")))

        host_display = hostname or f"host_{idx}"

        # required fields
        if not hostname or not ip:
            results.append({"host": host_display, "ok": False, "error": "Missing Hostname or IP"})
            continue

        # check if host already exists
        try:
            exists = _zabbix_host_exists(auth, hostname)
        except HTTPException as e:
            results.append({"host": host_display, "ok": False, "error": f"Failed to check existing host: {str(e.detail) if hasattr(e, 'detail') else str(e)}"})
            continue
        if exists:
            results.append({"host": host_display, "ok": False, "error": "Host already exists"})
            continue

        # build interface object
        iface_type = INTERFACE_TYPE_MAP.get(host_type, INTERFACE_TYPE_MAP.get("Agent", 1))
        interface_obj = {
            "type": iface_type,
            "main": 1,
            "useip": 1,
            "ip": str(ip),
            "dns": "",
            "port": port_val
        }

        # groups param: frontend may pass numeric groupid or a group name; prefer numeric if looks numeric
        groups_param: List[Dict[str, str]] = []
        if hostgroup:
            if isinstance(hostgroup, str) and "," in hostgroup:
                for g in hostgroup.split(","):
                    g = g.strip()
                    if g:
                        groups_param.append({"groupid": str(g)})
            else:
                groups_param.append({"groupid": str(hostgroup)})

        # templates param
        templates_param: List[Dict[str, str]] = []
        if templateid:
            templates_param = [{"templateid": str(templateid)}]

        # monitored_by mapping
        monitored_by_val = _get_field_ci(h, "MonitoredBy", "monitoredby", "mentoredBy", "mentoredby")
        monitored_by_mapped = None
        if monitored_by_val is not None:
            m_norm = str(monitored_by_val).lower().strip()
            monitored_by_mapped = MONITORED_BY_MAP.get(m_norm)

        # Build RPC params (base)
        rpc_params: Dict[str, Any] = {
            "host": str(hostname),
            "interfaces": [interface_obj],
            "inventory_mode": 1,
        }
        if groups_param:
            rpc_params["groups"] = groups_param
        if templates_param:
            rpc_params["templates"] = templates_param

        # attach monitored_by if provided/mapped
        if monitored_by_mapped is not None:
            rpc_params["monitored_by"] = int(monitored_by_mapped)

        # --- PROXY handling: ensure proxy id present if monitored_by == proxy (1) ---
        # Accept either:
        #  - numeric ProxyID / proxyid field in incoming host object, OR
        #  - ProxyName / proxy_name that we can map to PROXY_NAME_TO_ID
        # extract proxy values ONCE
        proxyid = _get_field_ci(h, "ProxyID", "proxyid")
        proxy_name = _get_field_ci(h, "ProxyName", "proxy_name")

        proxy_groupid = _get_field_ci(h, "ProxyGroupID", "proxy_groupid", "proxygroup", "proxy_group")
        proxy_group_name = _get_field_ci(h, "ProxyGroupName", "proxy_group_name")

        # normalize name keys to uppercase for mapping
        if proxy_name:
            proxy_name = str(proxy_name).strip().upper()

        if proxy_group_name:
            proxy_group_name = str(proxy_group_name).strip().upper()

        if monitored_by_mapped == 1:
            resolved = proxyid or None
            if not resolved and proxy_name and proxy_name in PROXY_NAME_TO_ID:
                resolved = PROXY_NAME_TO_ID[proxy_name]
        
            if resolved:
                rpc_params["proxyid"] = str(resolved)   # <-- use "proxyid" (string)
            else:
                results.append({ "host": host_display, "ok": False, "error": "Monitored by Proxy selected but no proxy id provided." })
                continue

        # If monitored_by is proxy group (2), attach proxy_groupid if provided/resolvable
        if monitored_by_mapped == 2:
            resolved_pg = proxy_groupid or None
            if not resolved_pg and proxy_group_name and proxy_group_name in PROXY_GROUP_NAME_TO_ID:
                resolved_pg = PROXY_GROUP_NAME_TO_ID[proxy_group_name]

            if resolved_pg:
                rpc_params["proxy_groupid"] = str(resolved_pg)
            else:
                results.append({
                    "host": host_display,
                    "ok": False,
                    "error": "Monitored by Proxy Group selected but no proxy_group id provided (ProxyGroupID or ProxyGroupName -> id required)."
                })
                continue

        # Call Zabbix to create host
        try:
            resp = _zabbix_rpc("host.create", rpc_params, auth, req_id=200 + idx)
        except HTTPException:
            raise  # bubble up server-level exceptions
        except Exception as e:
            results.append({"host": host_display, "ok": False, "error": str(e)})
            continue

        if resp.get("error"):
            results.append({"host": host_display, "ok": False, "error": resp["error"]})
        else:
            results.append({"host": host_display, "ok": True, "result": resp.get("result")})

    return {"results": results}

@app.get("/hosts/list")
def list_hosts(hostgroup: Optional[str] = None, hostname: Optional[str] = None):
    """
    Return hosts with selected fields:
      - hostid
      - hostname (host)
      - ip (first interface.useip==1 or interfaces[0])
      - groups: [{ groupid, name }, ...]
      - templates: [ templateid, ... ]
      - proxy_hostid (if any)
      - proxy_groupid (if any)
      - monitored_by (Zabbix monitored_by id if provided)

    Optional query params:
      - hostgroup: filter by hostgroup name (will resolve group ids with hostgroup.get search)
      - hostname: filter by exact host name
    """
    # login using env creds
    try:
        auth = _zabbix_login()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Zabbix auth failed: {str(e)}")

    # If hostgroup name provided, try to resolve group ids (search)
    group_ids = None
    if hostgroup and hostgroup.strip():
        try:
            group_ids = _get_hostgroup_id_search(auth, hostgroup.strip())
            if not group_ids:
                return {"message": f"Hostgroup '{hostgroup}' not found", "data": []}
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"Failed to resolve hostgroup: {e}")

    # build host.get params
    params: Dict[str, Any] = {
        "output": ["hostid", "host", "name", "proxy_hostid", "proxy_groupid", "monitored_by"],
        "selectInterfaces": ["interfaceid", "ip", "dns", "port", "useip", "main", "type"],
        "selectGroups": ["groupid", "name"],
        "selectParentTemplates": ["templateid"],
        "limit": 10000
    }
    if group_ids:
        # Zabbix expects a single group id or list; pass list
        params["groupids"] = group_ids
    if hostname and hostname.strip():
        params["filter"] = {"host": [hostname.strip()]}

    # call host.get
    try:
        resp = _zabbix_rpc("host.get", params, auth, req_id=500)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch hosts from Zabbix: {e}")

    if resp.get("error"):
        raise HTTPException(status_code=502, detail=f"Zabbix error: {resp['error']}")

    raw_hosts = resp.get("result", [])
    out: List[Dict[str, Any]] = []

    for h in raw_hosts:
        # extract ip from first interface that uses ip, or the very first interface
        ip = ""
        interfaces = h.get("interfaces") or []
        if interfaces:
            # prefer interface where useip==1 and main==1 if present
            chosen = None
            for iface in interfaces:
                try:
                    if int(iface.get("useip", 0)) == 1 and int(iface.get("main", 0)) == 1:
                        chosen = iface
                        break
                except Exception:
                    pass
            if not chosen:
                chosen = interfaces[0]
            ip = chosen.get("ip") or ""

        groups_list = []
        for g in h.get("groups") or []:
            groups_list.append({"groupid": g.get("groupid"), "name": g.get("name")})

        templates_list = []
        for t in h.get("parentTemplates") or h.get("templates", []) or []:
            # parentTemplates returns {"templateid": "xxx"}, templates may be returned differently
            if isinstance(t, dict) and t.get("templateid"):
                templates_list.append(t.get("templateid"))
            elif isinstance(t, str):
                templates_list.append(t)

        out.append({
            "hostid": h.get("hostid"),
            "hostname": h.get("host"),
            "ip": ip,
            "groups": groups_list,
            "templateids": templates_list,
            "proxy_hostid": h.get("proxy_hostid") or None,
            "proxy_groupid": h.get("proxy_groupid") or None,
            "monitored_by": h.get("monitored_by") if "monitored_by" in h else None
        })

    return {"data": out}


