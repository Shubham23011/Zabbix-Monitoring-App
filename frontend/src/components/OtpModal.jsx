import { useState } from "react";
import { useNavigate } from "react-router-dom";
// import "./ReportingModal.css";

export default function OtpModal({ username, onClose }) {
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleVerify = async (e) => {
    e.preventDefault();
    setMessage("");
    setLoading(true);
    try {
      const res = await fetch("http://127.0.0.1:8000/reporting/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "OTP verification failed");

      // success -> navigate to reporting page
      onClose?.();
      navigate("/reporting", { state: { user: username } });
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
        <h3>Enter OTP</h3>
        <form onSubmit={handleVerify}>
          <input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter OTP" required />
          <button className="btn-primary" type="submit" disabled={loading}>{loading ? "Verifying..." : "Verify OTP"}</button>
        </form>
        {message && <p className="modal-message">{message}</p>}
      </div>
    </div>
  );
}
