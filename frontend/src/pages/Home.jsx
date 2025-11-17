import React from "react";
import LoginForm from "../components/LoginForm";
import "./Home.css";

function Home() {
  return (
    <div className="container">
      {/* <h1 className="welcome-text">Welcome to Zabbix</h1> */}
      <LoginForm />
    </div>
  );
}

export default Home;
