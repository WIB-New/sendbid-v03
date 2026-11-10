import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Nav from "./components/Nav";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Send from "./pages/Send";
import Receive from "./pages/Receive";
import Transfers from "./pages/Transfers";
import Wallet from "./pages/Wallet";
import Agent from "./pages/Agent";
import Profile from "./pages/Profile";
import { useAuth } from "./auth";

function Guard({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page"><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  return children;
}

export default function App() {
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <Nav />
      <div style={{ flex: 1 }}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/send" element={<Guard><Send /></Guard>} />
          <Route path="/receive" element={<Receive />} />
          <Route path="/transfers" element={<Guard><Transfers /></Guard>} />
          <Route path="/wallet" element={<Guard><Wallet /></Guard>} />
          <Route path="/agent" element={<Agent />} />
          <Route path="/profile" element={<Guard><Profile /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      <Footer />
    </div>
  );
}
