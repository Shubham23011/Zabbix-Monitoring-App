# Issues faced during development:






# Issue resolved for bulk fetching of unsupported items earlier we are passing only state:1 in filter 
# def _get_items_for_hostids(auth: str, host_ids: List[str]) -> List[Dict[str, Any]]:
#     """
#     Bulk fetch items for given host IDs that are in unsupported state (state=1).
#     Returns item objects including their 'hosts' info.
#     """
#     if not host_ids:
#         return []

#     payload = {
#         "jsonrpc": "2.0",
#         "method": "item.get",
#         "params": {
#             "hostids": host_ids,
#             "output": ["name", "key_", "type", "error"],
#             "filter": {"state": 1, "status": 0},
#             "selectHosts": ["hostid", "host", "name"],
#             "limit": 5
#         },
#         "auth": auth,
#         "id": 4
#     }
#     r = requests.post(ZABBIX_URL, json=payload, timeout=60)
#     r.raise_for_status()
#     return r.json().get("result", [])







# Issue resolved for regEX i.e if we write MTAAS then it fetches all unsupported items with prefix MTAAS
# def _get_hostgroup_id_search(auth: str, group_name: str) -> List[str]:
#     payload = {
#         "jsonrpc": "2.0",
#         "method": "hostgroup.get",
#         "params": {
#             "output": "extend",
#             "search": {"name": group_name},   # e.g. "MTAAS/"
#             "startSearch": True               # does a LIKE "group_name%"
#         },
#         "auth": auth,
#         "id": 2
#     }
#     r = requests.post(ZABBIX_URL, json=payload, timeout=15)
#     r.raise_for_status()
#     res = r.json().get("result", [])
#     return [g["groupid"] for g in res] if res else []







# Issue resolved for proxy
# I am passing proxy_hostid to backend which fetched results from host.create api which expects proxyid instead of proxy_hostid that's why error is throwing proxyid missing
# zabbix host.create documentation helped me to find the issue 
        # if monitored_by_mapped == 1:
        #     resolved = proxyid or None
        #     if not resolved and proxy_name and proxy_name in PROXY_NAME_TO_ID:
        #         resolved = PROXY_NAME_TO_ID[proxy_name]
        
        #     if resolved:
        #         rpc_params["proxyid"] = str(resolved)   # <-- use "proxyid" (string)
        #     else:
        #         results.append({ "host": host_display, "ok": False, "error": "Monitored by Proxy selected but no proxy id provided." })
        #         continue