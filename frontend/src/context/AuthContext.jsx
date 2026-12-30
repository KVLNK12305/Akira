/* eslint-disable react-refresh/only-export-components */
import { createContext, useState, useContext, useEffect } from 'react';
import api from '../api/axios';

const AuthContext = createContext();
const CHALLENGE = 'mfa_challenge';

const readChallenge = () => {
  try {
    return JSON.parse(sessionStorage.getItem(CHALLENGE));
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  // ⚡ STATE MANAGEMENT
  const [user, setUser] = useState(null);
  // Survives a refresh, so a reload does not strand someone between password and code.
  const [challenge, setChallenge] = useState(readChallenge);
  const [loading, setLoading] = useState(true);

  // 1. 🔄 REHYDRATE USER ON APP START
  useEffect(() => {
    const loadUser = async () => {
      try {
        // 📡 Call /auth/me - Browser sends Cookie AND Bearer header if available
        const res = await api.get('/auth/me');

        if (res.data.success) {
          setUser(res.data.user);
        }
      } catch {
        // Not logged in or session expired - this is fine for initial load
      }

      setLoading(false);
    };

    loadUser();
  }, []);

  /** The sign-in waiting for a code: { email, id, step }, where step is "email", "enroll" or "totp". */
  const saveChallenge = (next) => {
    setChallenge(next);
    if (next) sessionStorage.setItem(CHALLENGE, JSON.stringify(next));
    else sessionStorage.removeItem(CHALLENGE);
  };

  // 2. STANDARD LOGIN (Triggers OTP)
  const login = async (email, password) => {
    try {
      const normalizedEmail = email.toLowerCase();
      const res = await api.post('/auth/login', { email: normalizedEmail, password });

      if (res.data.success) {
        saveChallenge({ email: normalizedEmail, id: res.data.challengeId, step: res.data.step });
        return { success: true, requireMfa: true };
      }
    } catch (error) {
      console.error("Login Failed:", error.response?.data?.message);
      return { success: false, error: error.response?.data?.error || "Login Failed" };
    }
  };

  // 3. ⚡ SMART GOOGLE LOGIN (with Server-side OAuth Verification)
  const googleLogin = async (googleEmail, profilePicture, accessToken) => {
    try {
      const normalizedEmail = googleEmail.toLowerCase();
      const res = await api.post('/auth/google', { email: normalizedEmail, profilePicture, accessToken });

      if (res.data.success) {
        saveChallenge({ email: normalizedEmail, id: res.data.challengeId, step: res.data.step });
        return { success: true, requireMfa: true };
      }
    } catch (error) {
      console.error("Google Auth Failed:", error.response?.data);
      return {
        success: false,
        error: error.response?.data?.error || "Google Login Failed"
      };
    }
  };

  // 4. ✅ MFA SUCCESS HANDLER
  const setAuthSuccess = (newToken, newUser) => {
    if (newToken) {
      localStorage.setItem('token', newToken);
    }
    saveChallenge(null);
    setUser(newUser || newToken);
  };

  // 5. LOGOUT
  const logout = async () => {
    try {
      await api.get('/auth/logout');
    } catch (err) {
      console.error("Logout failed:", err);
    }
    setUser(null);
    saveChallenge(null);
    localStorage.removeItem('token');
  };

  // 6. REGISTER
  const register = async (username, email, password, role) => {
    try {
      const normalizedEmail = email.toLowerCase();
      const res = await api.post('/auth/register', { username, email: normalizedEmail, password, role });

      if (res.data.success && res.data.requireMfa) {
        saveChallenge({ email: normalizedEmail, id: res.data.challengeId, step: res.data.step });
        return { success: true, requireMfa: true };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || "Registration Failed" };
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      challenge,
      setStep: (step) => saveChallenge({ ...challenge, step }),
      loading,
      login,
      googleLogin,
      logout,
      register,
      setAuthSuccess,
      updateUser: (newData) => setUser(prev => ({ ...prev, ...newData }))
    }}>
      {/* 🛡️ THE GATEKEEPER: Don't render children until we know who you are */}
      {loading ? <div className="min-h-screen bg-page" /> : children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);