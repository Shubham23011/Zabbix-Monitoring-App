import { useState } from "react";
import OtpModal from "./OtpModal";
// import "./ReportingModal.css";

export default function ReportingModal({ onClose }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const res = await fetch("http://127.0.0.1:8000/reporting/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to request OTP");
      setMessage("OTP sent to your registered email.");
      setShowOtpModal(true);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <button className="modal-close" onClick={onClose}>×</button>
        <h3>Reporting - Re-authenticate</h3>

        <form onSubmit={handleRequestOtp} className="reporting-form">
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" required />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
          <button type="submit" className="btn-primary" disabled={loading}>{loading ? "Sending..." : "Send OTP"}</button>
        </form>

        {message && <p className="modal-message">{message}</p>}
      </div>

      {showOtpModal && (
        <OtpModal username={username} onClose={() => { setShowOtpModal(false); onClose(); }} />
      )}
    </div>
  );
}
