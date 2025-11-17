// Automation.jsx
import React, { useEffect, useState, useRef, memo } from "react";
import "./Automation.css";

/* (keep PROXIES, PROXY_GROUPS, DEFAULT_PORTS definitions same as before) */

const DEFAULT_PORTS = {
    Agent: 10050,
    SNMP: 161,
    JMX: 12345,
    IPMI: 623,
};

const PROXIES = [
    { label: "MTAASCHNPROXY01", value: "10850" },
    { label: "MTAASCHNPROXY02", value: "10852" },
    { label: "MTAASNJPRX02", value: "11079" },
    { label: "MTAASNJPRX01", value: "11080" },
    { label: "MTAASAZUPRX01", value: "11104" },
    { label: "NJNEWPROXY01", value: "11182" },
];

const PROXY_GROUPS = [
    { label: "NJ_PROXY", value: "1" },
    { label: "CH_PROXY", value: "2" },
];

/**
 * CredentialsStep (memoized) - receives props and exposes callbacks.
 * - Uses refs to preserve focus during rapid re-renders.
 */
const CredentialsStep = memo(function CredentialsStep({ payloadLength, username, password, setUsername, setPassword, useSame, setUseSame, onBack, onCreate, creating, credError, createResult }) {
    const userRef = useRef(null);
    const passRef = useRef(null);

    // onChange helpers that keep focus on the input to avoid the "lose focus after 1 char" bug
    const handleUserChange = (e) => {
        setUsername(e.target.value);
        // maintain focus
        setTimeout(() => userRef.current && userRef.current.focus(), 0);
    };

    const handlePassChange = (e) => {
        setPassword(e.target.value);
        setTimeout(() => passRef.current && passRef.current.focus(), 0);
    };

    return (
        <div>
            <h3>Credentials (next)</h3>
            <p>We have <strong>{payloadLength}</strong> host(s) to create.</p>

            <div style={{ marginTop: 12, display: "grid", gap: 10, maxWidth: 520 }}>
                <label className="filter-label">
                    <span>Username</span>
                    <input
                        ref={userRef}
                        type="text"
                        value={username}
                        onChange={handleUserChange}
                        placeholder="Enter username"
                        autoComplete="off"
                        spellCheck={false}
                        inputMode="text"
                    />
                </label>

                <label className="filter-label">
                    <span>Password</span>
                    <input
                        ref={passRef}
                        type="password"
                        value={password}
                        onChange={handlePassChange}
                        placeholder="Enter password"
                        autoComplete="off"
                        spellCheck={false}
                    />
                </label>

                {/* <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={useSame} onChange={(e) => setUseSame(e.target.checked)} />
          <span>Use these credentials for all hosts</span>
        </label> */}

                {credError && <div className="error-text">{credError}</div>}

                <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                    <button className="host-clear" onClick={onBack} disabled={creating}>Back</button>
                    <button className="fetch-btn" onClick={onCreate} disabled={creating}>{creating ? "Creating..." : "Create Hosts"}</button>
                </div>

                {createResult && (
                    <div style={{ marginTop: 12 }}>
                        {createResult.ok ? (
                            <div style={{ color: "#d0ffd6" }}>
                                ✅ {createResult.message}
                                {createResult.response && <pre style={{ marginTop: 8, background: "#081018", color: "#bfe7c9", padding: 8, borderRadius: 6 }}>{JSON.stringify(createResult.response, null, 2)}</pre>}
                            </div>
                        ) : (
                            <div style={{ color: "#ffd6d6" }}>
                                ❌ {String(createResult.message)}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
});

export default function AutomationContent({ selectedHost, selectedSub }) {
    const [creationStep, setCreationStep] = useState(1);
    const [hostType, setHostType] = useState("Agent");
    const [monitoredBy, setMonitoredBy] = useState("Server");
    const [port, setPort] = useState(DEFAULT_PORTS["Agent"]);
    const [singleEntry, setSingleEntry] = useState({
        Hostname: "",
        IP: "",
        Hostgroup: "",
        TemplateID: "",
        ProxyID: "",
        ProxyGroupID: "",
    });
    const [csvRows, setCsvRows] = useState([]);
    const [csvError, setCsvError] = useState(null);
    const [bulkMode, setBulkMode] = useState(false);
    const fileInputRef = useRef(null);

    // payload and credentials state
    const [creationPayload, setCreationPayload] = useState(null);
    const [credUsername, setCredUsername] = useState("");
    const [credPassword, setCredPassword] = useState("");
    const [useSameCreds, setUseSameCreds] = useState(true);
    const [creating, setCreating] = useState(false);
    const [createResult, setCreateResult] = useState(null);
    const [credError, setCredError] = useState(null);

    useEffect(() => {
        setPort(DEFAULT_PORTS[hostType] || "");
    }, [hostType]);

    // useEffect(() => {
    //     setSingleEntry((prev) => ({
    //         ...prev,
    //         ProxyID: monitoredBy === "Proxy" ? prev.ProxyID : "",
    //         ProxyGroupID: monitoredBy === "Proxy Group" ? prev.ProxyGroupID : "",
    //     }));
    // }, [monitoredBy]);

    const handleSingleChange = (k, v) => {
        setSingleEntry((prev) => ({ ...prev, [k]: v }));
    };

    const handleNextFromType = () => {
        if (!hostType) return;
        if (monitoredBy === "Proxy" && !singleEntry.ProxyID) {
            setCsvError("Please select a Proxy before continuing.");
            return;
        }
        if (monitoredBy === "Proxy Group" && !singleEntry.ProxyGroupID) {
            setCsvError("Please select a Proxy Group before continuing.");
            return;
        }
        setCsvError(null);
        setCreationStep(2);
    };

    // parseCsv (same robust parser). Headerless detection included.
    const parseCsv = async (file) => {
        setCsvError(null);
        setCsvRows([]);
        if (!file) return;
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
        if (lines.length === 0) {
            setCsvError("CSV is empty.");
            return;
        }

        const header = lines[0].split(",").map((h) => h.trim());
        const expected = ["Hostname", "IP", "Hostgroup", "TemplateID"];
        const headerLower = header.map((h) => h.toLowerCase());
        const expectedLower = expected.map((e) => e.toLowerCase());
        const allPresent = expectedLower.every((h) => headerLower.includes(h));
        let headerless = false;
        if (!allPresent) {
            const firstRowFirstCol = header[0] || "";
            if (/^[0-9]/.test(firstRowFirstCol) || !/[a-zA-Z]/.test(firstRowFirstCol)) {
                headerless = true;
            } else {
                setCsvError(`Expected header: ${expected.join(", ")} (case-insensitive). Found: ${header.join(", ")}`);
                return;
            }
        }

        const colIndex = {};
        if (!headerless) {
            header.forEach((h, idx) => { colIndex[h.toLowerCase().trim()] = idx; });
        } else {
            colIndex["hostname"] = 0;
            colIndex["ip"] = 1;
            colIndex["hostgroup"] = 2;
            colIndex["templateid"] = 3;
        }

        const splitCsvLine = (line) => {
            const cols = [];
            let cur = "";
            let inQuotes = false;
            for (let i = 0; i < line.length; i++) {
                const ch = line[i];
                if (ch === '"') {
                    if (inQuotes && line[i + 1] === '"') {
                        cur += '"';
                        i++;
                    } else {
                        inQuotes = !inQuotes;
                    }
                } else if (ch === "," && !inQuotes) {
                    cols.push(cur);
                    cur = "";
                } else {
                    cur += ch;
                }
            }
            cols.push(cur);
            return cols.map((c) => c.trim());
        };

        const rows = [];
        const startIndex = headerless ? 0 : 1;
        for (let i = startIndex; i < lines.length; i++) {
            const raw = lines[i];
            if (!raw || raw.trim() === "") continue;
            const cols = splitCsvLine(raw);
            const obj = {
                Hostname: cols[colIndex["hostname"]] ?? "",
                IP: cols[colIndex["ip"]] ?? "",
                Hostgroup: cols[colIndex["hostgroup"]] ?? "",
                TemplateID: cols[colIndex["templateid"]] ?? "",
            };
            if (!obj.Hostname || !obj.IP) obj.__invalid = true;
            rows.push(obj);
        }

        if (rows.length === 0) {
            setCsvError("No data rows found in CSV.");
            return;
        }
        const invalidCount = rows.filter((r) => r.__invalid).length;
        if (invalidCount > 0) setCsvError(`${invalidCount} row(s) missing required Hostname/IP.`);
        setCsvRows(rows);
    };

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        parseCsv(file);
        setBulkMode(true);
    };

    // in AutomationContent mapEntryToRpc
    // in AutomationContent - replace existing mapEntryToRpc with this version
    // 1) Robust mapEntryToRpc: populate redundant keys (ProxyID, proxyid, proxy_hostid)
    const mapEntryToRpc = (entry) => {
        const rpc = {
            host: entry.Hostname || entry.host || "",
            ip: entry.IP || entry.ip || "",
            Type: hostType || entry.Type || entry.type || "Agent",
            Port: entry.Port || port || DEFAULT_PORTS[hostType] || DEFAULT_PORTS.Agent,
            MonitoredBy: monitoredBy || entry.MonitoredBy,
        };

        if (entry.Hostgroup) rpc.groupid = String(entry.Hostgroup);
        if (entry.groupid) rpc.groupid = String(entry.groupid);
        if (entry.TemplateID) rpc.templateid = String(entry.TemplateID);
        if (entry.templateid) rpc.templateid = String(entry.templateid);

        const m = String(rpc.MonitoredBy || "").trim().toLowerCase();

        const resolvedProxyId = String(entry.ProxyID || entry.proxyid || entry.proxy_hostid || entry.proxy || "").trim();
        const resolvedProxyGroupId = String(entry.ProxyGroupID || entry.proxy_groupid || entry.proxygroup || entry.proxy_group || "").trim();

        if (m === "proxy") {
            if (resolvedProxyId) {
                // attach all sensible names so server mapping finds one
                rpc.ProxyID = resolvedProxyId;
                rpc.proxyid = resolvedProxyId;
                rpc.proxy_hostid = resolvedProxyId;
            } else {
                // explicit empty so backend validation is clear
                rpc.ProxyID = "";
            }
        }

        if (m === "proxy group" || m === "proxy_group" || m === "proxygroup") {
            if (resolvedProxyGroupId) {
                rpc.ProxyGroupID = resolvedProxyGroupId;
                rpc.proxy_groupid = resolvedProxyGroupId;
            } else {
                rpc.ProxyGroupID = "";
            }
        }

        return rpc;
    };


    // 2) In handleSubmitCreation, before mapping to RPC, ensure each entry explicitly receives the chosen proxy id
    const handleSubmitCreation = () => {
        let payload;
        const m = String(monitoredBy || "").trim().toLowerCase();

        if (bulkMode) {
            if (csvRows.length === 0) {
                setCsvError("Upload a valid CSV before submitting.");
                return;
            }

            // build payload entries and explicitly attach proxy/proxy_group fields
            const prepared = csvRows.map((r, idx) => {
                const entry = { ...r };

                if (m === "proxy") {
                    // CSV value wins, else UI selection
                    entry.ProxyID = String(entry.ProxyID || entry.proxyid || singleEntry.ProxyID || "").trim();
                    entry.proxyid = entry.ProxyID;
                    entry.proxy_hostid = entry.ProxyID;
                }

                if (m === "proxy group") {
                    entry.ProxyGroupID = String(entry.ProxyGroupID || entry.proxy_groupid || singleEntry.ProxyGroupID || "").trim();
                    entry.proxy_groupid = entry.ProxyGroupID;
                }

                // Defensive: ensure Hostname/IP keys exist under expected names
                if (!entry.Hostname && entry.host) entry.Hostname = entry.host;
                if (!entry.IP && entry.ip) entry.IP = entry.ip;

                return mapEntryToRpc(entry);
            });

            payload = prepared;
        } else {
            const missing = ["Hostname", "IP"].filter((k) => !singleEntry[k]?.toString().trim());
            if (missing.length > 0) {
                setCsvError(`Missing required fields: ${missing.join(", ")}`);
                return;
            }

            const single = { ...singleEntry };

            if (m === "proxy") {
                single.ProxyID = String(single.ProxyID || single.proxyid || "").trim();
                single.proxyid = single.ProxyID;
                single.proxy_hostid = single.ProxyID;
            }
            if (m === "proxy group") {
                single.ProxyGroupID = String(single.ProxyGroupID || single.proxy_groupid || "").trim();
                single.proxy_groupid = single.ProxyGroupID;
            }

            // normalize keys
            if (!single.Hostname && single.host) single.Hostname = single.host;
            if (!single.IP && single.ip) single.IP = single.ip;

            payload = [mapEntryToRpc(single)];
        }

        // debug logs — confirm in browser console and network pane
        // eslint-disable-next-line no-console
        console.log("Prepared creation payload (frontend):", payload);
        setCreationPayload(payload);
        setCsvError(null);
        setCreationStep(3);
    };



    const handleResetCreation = () => {
        setCreationStep(1);
        setHostType("Agent");
        setMonitoredBy("Server");
        setSingleEntry({ Hostname: "", IP: "", Hostgroup: "", TemplateID: "", ProxyID: "", ProxyGroupID: "" });
        setCsvRows([]);
        setBulkMode(false);
        setCsvError(null);
        setCreationPayload(null);
        setCredUsername("");
        setCredPassword("");
        setCreateResult(null);
        if (fileInputRef.current) fileInputRef.current.value = null;
    };

    // CREATE hosts call - sends credentials + hosts
    const handleCreateHosts = async () => {
        setCredError(null);
        setCreateResult(null);

        if (!creationPayload || creationPayload.length === 0) {
            setCredError("No hosts to create.");
            return;
        }
        if (!credUsername || !credPassword) {
            setCredError("Please enter username and password.");
            return;
        }

        const body = {
            hosts: creationPayload,
            credentials: { username: credUsername, password: credPassword, use_same_for_all: !!useSameCreds },
        };

        setCreating(true);
        try {
            // change URL to full backend url if needed
            const res = await fetch("/hosts/create", {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(body),
            });

            const txt = await res.text();
            let data;
            try { data = JSON.parse(txt); } catch { data = { raw: txt }; }

            if (!res.ok) {
                const detail = data.detail || data.message || data.raw || `HTTP ${res.status}`;
                setCreateResult({ ok: false, message: String(detail) });
            } else {
                setCreateResult({ ok: true, message: "Hosts creation request submitted.", response: data });
            }
        } catch (err) {
            setCreateResult({ ok: false, message: String(err) });
        } finally {
            setCreating(false);
        }
    };

    return (
        <div className="content-panel">
            <h2>Host Onboarding</h2>
            {!selectedHost && <p>Select a host from the Automation menu to view actions for that host.</p>}

            {selectedHost && selectedSub?.key === "host_creation" && (
                <div style={{ marginTop: 8 }}>
                    {creationStep === 1 && (
                        <div>
                            <div className="step1-select-row" style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                                <div className="select-wrap type">
                                    <span className="select-label">Type of Host</span>
                                    <select value={hostType} onChange={(e) => setHostType(e.target.value)}>
                                        <option>Agent</option>
                                        <option>SNMP</option>
                                        <option>JMX</option>
                                        <option>IPMI</option>
                                    </select>
                                </div>

                                <div className="select-wrap monitored">
                                    <span className="select-label">Monitored By</span>
                                    <select value={monitoredBy} onChange={(e) => setMonitoredBy(e.target.value)}>
                                        <option>Server</option>
                                        <option>Proxy</option>
                                        <option>Proxy Group</option>
                                    </select>
                                </div>
                            </div>

                            {monitoredBy === "Proxy" && (
                                <label className="filter-label" style={{ minWidth: 320, marginTop: 12 }}>
                                    <span>Select Proxy</span>
                                    <select value={singleEntry.ProxyID} onChange={(e) => handleSingleChange("ProxyID", e.target.value)}>
                                        <option value="">-- choose proxy --</option>
                                        {PROXIES.map((p) => <option key={p.value} value={p.value}>{p.label} ({p.value})</option>)}
                                    </select>
                                </label>
                            )}

                            {monitoredBy === "Proxy Group" && (
                                <label className="filter-label" style={{ minWidth: 320, marginTop: 12 }}>
                                    <span>Select Proxy Group</span>
                                    <select value={singleEntry.ProxyGroupID} onChange={(e) => handleSingleChange("ProxyGroupID", e.target.value)}>
                                        <option value="">-- choose proxy group --</option>
                                        {PROXY_GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label} ({g.value})</option>)}
                                    </select>
                                </label>
                            )}

                            <div style={{ marginTop: 14 }}>
                                <button className="fetch-btn" onClick={handleNextFromType}>NEXT</button>
                            </div>
                        </div>
                    )}

                    {creationStep === 2 && (
                        <div>
                            <div style={{ marginTop: 8 }}>
                                <label className="filter-label" style={{ minWidth: 320 }}>
                                    <span>Hostname</span>
                                    <input type="text" value={singleEntry.Hostname} onChange={(e) => handleSingleChange("Hostname", e.target.value)} placeholder="Enter Hostname" />
                                </label>

                                <label className="filter-label" style={{ minWidth: 320, marginTop: 8 }}>
                                    <span>IP</span>
                                    <input type="text" value={singleEntry.IP} onChange={(e) => handleSingleChange("IP", e.target.value)} placeholder="Enter IP" />
                                </label>

                                <label className="filter-label" style={{ minWidth: 320, marginTop: 8 }}>
                                    <span>Hostgroup</span>
                                    <input type="text" value={singleEntry.Hostgroup} onChange={(e) => handleSingleChange("Hostgroup", e.target.value)} placeholder="Enter Hostgroup (optional)" />
                                </label>

                                <label className="filter-label" style={{ minWidth: 320, marginTop: 8 }}>
                                    <span>Template ID</span>
                                    <input type="text" value={singleEntry.TemplateID} onChange={(e) => handleSingleChange("TemplateID", e.target.value)} placeholder="Enter Template ID (optional)" />
                                </label>
                            </div>

                            <div style={{ marginTop: 12 }}>
                                <div style={{ marginBottom: 8 }}>
                                    <strong>Or upload CSV for bulk creation</strong>
                                </div>
                                <input ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={handleFileChange} />
                                <div style={{ marginTop: 8, fontSize: "0.9rem", color: "#cbdffd" }}>
                                    CSV header must include: <code>Hostname,IP,Hostgroup,TemplateID</code> (do not include ProxyID).
                                </div>
                            </div>

                            {csvError && <div style={{ marginTop: 10 }} className="error-text">{csvError}</div>}

                            {csvRows.length > 0 && (
                                <div style={{ marginTop: 12 }}>
                                    <strong>Parsed rows:</strong>
                                    <div style={{ maxHeight: 180, overflow: "auto", marginTop: 8 }}>
                                        <table className="data-table" style={{ width: "100%" }}>
                                            <thead>
                                                <tr>
                                                    <th>Hostname</th><th>IP</th><th>Hostgroup</th><th>TemplateID</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {csvRows.map((r, idx) => (
                                                    <tr key={idx} style={r.__invalid ? { opacity: 0.6 } : {}}>
                                                        <td>{r.Hostname}</td>
                                                        <td>{r.IP}</td>
                                                        <td>{r.Hostgroup}</td>
                                                        <td>{r.TemplateID}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            <div style={{ marginTop: 14, display: "flex", gap: 10 }}>
                                <button className="host-clear" onClick={handleResetCreation}>Back</button>
                                <button className="fetch-btn" onClick={handleSubmitCreation}>Next: Credentials</button>
                            </div>
                        </div>
                    )}

                    {creationStep === 3 && (
                        <div style={{ marginTop: 8 }}>
                            <CredentialsStep
                                payloadLength={Array.isArray(creationPayload) ? creationPayload.length : 0}
                                username={credUsername}
                                password={credPassword}
                                setUsername={setCredUsername}
                                setPassword={setCredPassword}
                                useSame={useSameCreds}
                                setUseSame={setUseSameCreds}
                                onBack={() => setCreationStep(2)}
                                onCreate={handleCreateHosts}
                                creating={creating}
                                credError={credError}
                                createResult={createResult}
                            />
                        </div>
                    )}
                </div>
            )}

            {selectedHost && selectedSub?.key === "host_deletion" && (
                <div>
                    <h3>Host Deletion</h3>
                    <p>Confirmation and deletion controls for <strong>{selectedHost}</strong>. Show a clear warning before API call.</p>
                </div>
            )}
        </div>
    );
}
