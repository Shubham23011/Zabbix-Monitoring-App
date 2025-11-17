import { useLocation } from "react-router-dom";
import "./Reporting.css";

export default function Reporting() {
  const location = useLocation();
  const user = location.state?.user || localStorage.getItem("user") || "Guest";

  return (
    <div className="reporting-page">
      <h2>Reporting Dashboard</h2>
      <p>Welcome, {user}. Reporting content will be here.</p>
      {/* Later: load reports endpoints using auth tokens or session */}
    </div>
  );
}
