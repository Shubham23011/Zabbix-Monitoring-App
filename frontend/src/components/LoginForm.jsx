import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import "./LoginForm.css";

function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState(""); // new
  const [message, setMessage] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(isRegister ? "Registering..." : "Logging in...");

    const url = isRegister ? "http://127.0.0.1:8000/register" : "http://127.0.0.1:8000/login";
    const body = isRegister
      ? { username, password, email } // registration includes email
      : { username, password };

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Something went wrong");

      if (isRegister) {
        setMessage("✅ Registration successful! You can now log in.");
        setIsRegister(false);
        setUsername("");
        setPassword("");
        setEmail("");
      } else {
        localStorage.setItem("user", username);
        navigate("/dashboard", { state: { user: username } });
      }
    } catch (error) {
      setMessage(error.message);
    }
  };

  const handleToggle = () => {
    setIsRegister((prev) => !prev);
    setUsername("");
    setPassword("");
    setEmail("");
    setMessage("");
    setShowPassword(false);
  };

  return (
    <div className="auth-container">
      <div className={`auth-box ${isRegister ? "mode-register" : "mode-login"}`}>
        <h2>{isRegister ? "Create Account" : "Zabbix"}</h2>
        <p className="subtitle">{isRegister ? "Register a new account" : "Login to your account"}</p>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="input-group">
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          {isRegister && (
            <div className="input-group">
              <input
                type="email"
                placeholder="Email (for OTPs)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required={isRegister}
              />
            </div>
          )}

          <div className="input-group password-group">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="eye-icon"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <FaEyeSlash /> : <FaEye />}
            </button>
          </div>

          <button type="submit" className="btn-primary">
            {isRegister ? "Register" : "Login"}
          </button>
        </form>

        <p className="toggle-text">
          {isRegister ? "Already have an account?" : "New here?"}{" "}
          <span className="toggle-link" onClick={handleToggle}>
            {isRegister ? "Login" : "Register"}
          </span>
        </p>

        {message && <p className="message">{message}</p>}
      </div>
    </div>
  );
}

export default LoginForm;
