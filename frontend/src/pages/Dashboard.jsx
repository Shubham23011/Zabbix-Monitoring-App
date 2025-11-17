import { useEffect, useState, useRef } from "react";
import { useLocation } from "react-router-dom";
import "./Dashboard.css";
import AutomationContent from "./Automation"; // <-- use the standalone Automation component

const HOSTS = [
  "NJ-isenselite01",
  "NJ-isenselite04",
  "CH-isenselite05",
  "CH-isenselite06",
  "AZ-isenselite03",
];

const CHISENS_SUB = [
  { key: "unsupported", label: "Unsupported Items" },
  { key: "triggers", label: "Trigger Dashboard" },
  { key: "agent", label: "Host Status Dashboard" },
];

// Zabbix item type mapping
const TYPE_MAP = {
  0: "Zabbix agent",
  1: "SNMPv1 agent",
  2: "Zabbix trapper",
  3: "Simple check",
  4: "SNMPv2 agent",
  5: "Zabbix internal",
  6: "SNMPv3 agent",
  7: "Zabbix agent (active)",
  8: "Zabbix aggregate",
  9: "Web item",
  10: "External check",
  11: "Database monitor",
  12: "IPMI agent",
  13: "SSH agent",
  14: "Telnet agent",
  15: "Calculated",
  16: "JMX agent",
  17: "SNMP trap",
  18: "Dependent item",
  19: "HTTP agent",
  20: "SNMP agent (active)",
};

// Default ports for host types
const DEFAULT_PORTS = {
  Agent: 10050,
  SNMP: 161,
  JMX: 12345,
  IPMI: 623,
};

// ==========================
// Reporting Section
// ==========================
function ReportingContent({ user, selectedHost, selectedSub }) {
  const [hostgroup, setHostgroup] = useState("");
  const [hostname, setHostname] = useState("");
  const [unsupportedData, setUnsupportedData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hasFetched, setHasFetched] = useState(false);
  const [expandedHosts, setExpandedHosts] = useState({});

  const handleFetch = async () => {
    setLoading(true);
    setError(null);
    setUnsupportedData([]);
    setHasFetched(false);

    try {
      const params = new URLSearchParams();
      if (hostgroup && hostgroup.trim()) params.append("hostgroup", hostgroup.trim());
      if (hostname && hostname.trim()) params.append("hostname", hostname.trim());

      const query = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(`http://localhost:8000/unsupported-items${query}`, {
        headers: { Accept: "application/json" },
      });

      if (!res.ok) {
        let text = await res.text();
        try {
          const j = JSON.parse(text);
          text = j.detail || j.message || text;
        } catch { }
        throw new Error(text || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setUnsupportedData(data.data || []);
    } catch (err) {
      console.error("Fetch error:", err);
      setError(err.message || "Failed to fetch unsupported items.");
    } finally {
      setLoading(false);
      setHasFetched(true);
    }
  };

  const handleExportCSV = () => {
    if (!unsupportedData || unsupportedData.length === 0) return;

    const headers = ["Host", "Hostname", "Item Name", "Key", "Type", "Error"];
    const rows = [headers];

    unsupportedData.forEach((host) => {
      const hostDisplay = host.name || host.host || "";
      (host.unsupported_items || []).forEach((item) => {
        const row = [
          hostDisplay,
          item.hostname || "",
          item.name || "",
          item.key || "",
          item.type !== undefined ? String(item.type) : "",
          item.error || "",
        ];
        const escaped = row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`);
        rows.push(escaped);
      });
    });

    const csvContent = rows.map((r) => r.join(",")).join("\n");
    const bom = "\uFEFF";
    const blob = new Blob([bom + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const ts = new Date();
    const filename = `unsupported_items_${ts.getFullYear()}${String(ts.getMonth() + 1).padStart(2, "0")}${String(ts.getDate()).padStart(2, "0")}_${String(ts.getHours()).padStart(2, "0")}${String(ts.getMinutes()).padStart(2, "0")}.csv`;
    a.href = url;
    a.setAttribute("download", filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toggleHost = (hostId) => {
    setExpandedHosts((prev) => ({ ...prev, [hostId]: !prev[hostId] }));
  };

  const compactHeading = selectedHost && selectedSub?.key === "unsupported";

  return (
    <div className="content-panel reporting-panel">
      <h2 className="reporting-title">
        {compactHeading ? selectedHost : `Reporting ${selectedHost ? `— ${selectedHost}` : ""}${selectedSub ? ` • ${selectedSub.label}` : ""}`}
      </h2>

      {!selectedHost && <p>Select a host from the dashboard menu to view details.</p>}

      {selectedHost && !selectedSub && (
        <p>
          Showing overview for <strong>{selectedHost}</strong>. Select a sub-option to explore more.
        </p>
      )}

      {selectedHost && selectedSub?.key === "unsupported" && (
        <div className="unsupported-section">
          <h3>Unsupported Items</h3>

          <div className="filter-box aligned">
            <label className="filter-label">
              <span>Hostgroup</span>
              <input type="text" value={hostgroup} onChange={(e) => setHostgroup(e.target.value)} placeholder="Enter Hostgroup name (optional)" />
            </label>

            <label className="filter-label">
              <span>Hostname</span>
              <input type="text" value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="Enter Hostname (optional)" />
            </label>

            <div className="filter-actions">
              <button className="fetch-btn" onClick={handleFetch} disabled={loading}>
                {loading ? "Fetching..." : "Fetch Unsupported Items"}
              </button>
            </div>
          </div>

          {error && <p className="error-text">{error}</p>}

          {hasFetched && !loading && unsupportedData.length === 0 && !error && <p>No unsupported items found for the given filters.</p>}

          {!loading && unsupportedData.length > 0 && (
            <>
              <div className="unsupported-summary">
                <div><strong>Total Hosts:</strong> {unsupportedData.length}</div>
                <div>
                  <strong>Total Unsupported Items:</strong>{" "}
                  {unsupportedData.reduce((sum, host) => sum + (host.unsupported_items?.length || 0), 0)}
                </div>
              </div>

              <div className="table-container wide">
                {[...unsupportedData]
                  .sort((a, b) => (b.unsupported_items?.length || 0) - (a.unsupported_items?.length || 0))
                  .map((host, i) => (
                    <div key={i} className="host-block">
                      <div
                        className="host-header"
                        onClick={() => toggleHost(host.hostid)}
                        style={{
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "10px 14px",
                          background: "rgba(255,255,255,0.03)",
                          borderRadius: "6px",
                          marginTop: "12px",
                        }}
                      >
                        <span className="host-name">
                          <strong>{host.name}</strong> ({host.unsupported_items?.length || 0} items)
                        </span>
                        <span style={{ transform: expandedHosts[host.hostid] ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s ease" }}>▶</span>
                      </div>

                      {expandedHosts[host.hostid] && (
                        <div style={{ marginTop: "10px", paddingLeft: "10px" }}>
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Hostname</th>
                                <th>Item Name</th>
                                <th>Key</th>
                                <th>TypeName</th>
                                <th>Error</th>
                              </tr>
                            </thead>
                            <tbody>
                              {host.unsupported_items.map((item, j) => (
                                <tr key={j}>
                                  <td>{item.hostname}</td>
                                  <td className="wrap-cell">{item.name}</td>
                                  <td className="wrap-cell">{item.key}</td>
                                  <td>{TYPE_MAP[item.type] || `Unknown (${item.type})`}</td>
                                  <td className="wrap-cell">{item.error}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
                <button className="export-btn" onClick={handleExportCSV}>
                  Export to CSV
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {selectedHost && selectedSub?.key === "triggers" && (
        <div>
          <h3>Trigger Dashboard</h3>
          <p>Trigger stats and graphs for <strong>{selectedHost}</strong>.</p>
        </div>
      )}

      {selectedHost && selectedSub?.key === "agent" && (
        <div>
          <h3>Host Status Dashboard</h3>
          <p>Agent health and connection status for <strong>{selectedHost}</strong>.</p>
        </div>
      )}
    </div>
  );
}

function UserLogContent({ user }) {
  return (
    <div className="content-panel">
      <h2>User Management</h2>
      <p>Showing login history for <strong>{user}</strong>.</p>
    </div>
  );
}

// ==========================
// Main Dashboard
// ==========================
export default function Dashboard() {
  const location = useLocation();
  const user = location.state?.user || localStorage.getItem("user") || "Guest";
  const [active, setActive] = useState("reporting");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [automationDropdownOpen, setAutomationDropdownOpen] = useState(false);
  const [selectedHost, setSelectedHost] = useState(null);
  const [selectedSub, setSelectedSub] = useState(null);

  const handleSelectHost = (host) => {
    if (selectedHost === host && active === "reporting") {
      setSelectedHost(null);
      setSelectedSub(null);
      return;
    }
    setSelectedHost(host);
    setSelectedSub(null);
    setActive("reporting");
    setDropdownOpen(true);
    setAutomationDropdownOpen(false);
  };

  const handleSelectSub = (sub) => {
    setSelectedSub(sub);
    setActive("reporting");
  };

  const handleSelectAutomationHost = (host) => {
    if (selectedHost === host && active === "automation") {
      setSelectedHost(null);
      return;
    }
    setSelectedHost(host);
    setSelectedSub(null);
    setActive("automation");
    setAutomationDropdownOpen(true);
    setDropdownOpen(false);
  };

  const handleSelectAutomationSub = (sub) => {
    setSelectedSub(sub);
    setActive("automation");
  };

  return (
    <div className="dashboard-shell">
      <aside className="left-nav">
        <div className="nav-header">
          <h3>Zabbix</h3>
          <div className="nav-user">{user}</div>
        </div>

        <div className={`nav-item ${active === "reporting" ? "active" : ""}`}>
          <button
            className="nav-btn"
            onClick={() => {
              setDropdownOpen((prev) => !prev);
              setAutomationDropdownOpen(false);
            }}
          >
            <div className="nav-btn-inner">
              <span className="nav-title">Dashboard</span>
              <span className={`caret ${dropdownOpen ? "open" : ""}`} />
            </div>
          </button>

          <div className={`hosts-dropdown ${dropdownOpen ? "open" : ""}`}>
            <div className="hosts-list">
              {HOSTS.map((h) => {
                const isSelected = selectedHost === h && active === "reporting";
                return (
                  <div className="host-row" key={h}>
                    <button className={`host-item ${isSelected ? "selected" : ""}`} onClick={() => handleSelectHost(h)}>
                      <span className="host-label">{h}</span>
                      <span className={`caret-small ${isSelected ? "open" : ""}`} />
                    </button>

                    {isSelected && (
                      <div className="hosts-submenu-inline" role="menu">
                        {CHISENS_SUB.map((s) => (
                          <button key={s.key} className={`sub-item ${selectedSub?.key === s.key ? "selected" : ""}`} onClick={() => handleSelectSub(s)}>
                            <span>{s.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className={`nav-item ${active === "automation" ? "active" : ""}`}>
          <button
            className="nav-btn"
            onClick={() => {
              setAutomationDropdownOpen((prev) => !prev);
              setDropdownOpen(false);
            }}
          >
            <div className="nav-btn-inner">
              <span className="nav-title">Automation</span>
              <span className={`caret ${automationDropdownOpen ? "open" : ""}`} />
            </div>
          </button>

          <div className={`hosts-dropdown ${automationDropdownOpen ? "open" : ""}`}>
            <div className="hosts-list">
              {HOSTS.map((h) => {
                const isSelected = selectedHost === h && active === "automation";
                return (
                  <div className="host-row" key={`auto-${h}`}>
                    <button className={`host-item ${isSelected ? "selected" : ""}`} onClick={() => handleSelectAutomationHost(h)}>
                      <span className="host-label">{h}</span>
                      <span className={`caret-small ${isSelected ? "open" : ""}`} />
                    </button>

                    {h === "CH-isenselite06" && isSelected && (
                      <div className="hosts-submenu-inline" role="menu">
                        <button className={`sub-item ${selectedSub?.key === "host_creation" ? "selected" : ""}`} onClick={() => handleSelectAutomationSub({ key: "host_creation", label: "Host Creation" })}>
                          Host Creation
                        </button>
                        <button className={`sub-item ${selectedSub?.key === "host_deletion" ? "selected" : ""}`} onClick={() => handleSelectAutomationSub({ key: "host_deletion", label: "Host Deletion" })}>
                          Host Deletion
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <button className={`nav-item ${active === "userlog" ? "active" : ""}`} onClick={() => { setActive("userlog"); setDropdownOpen(false); setAutomationDropdownOpen(false); setSelectedSub(null); }}>
          <div className="nav-title">User Management</div>
        </button>

        <div className="nav-spacer" />
        <button className="logout-btn" onClick={() => { localStorage.removeItem("user"); window.location.href = "/"; }}>
          Logout
        </button>
      </aside>

      <main className="main-area">
        <header className="main-header">
          <h1>Welcome to Zabbix</h1>
          <p className="sub">Manage dashboard, automation and user management from one place.</p>
        </header>

        <section className="main-content">
          {active === "reporting" && <ReportingContent user={user} selectedHost={selectedHost} selectedSub={selectedSub} />}
          {active === "automation" && <AutomationContent selectedHost={selectedHost} selectedSub={selectedSub} />}
          {active === "userlog" && <UserLogContent user={user} />}
        </section>
      </main>
    </div>
  );
}
