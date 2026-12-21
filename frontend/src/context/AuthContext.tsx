import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, VendorInfo } from '../types';
import api from '../services/api';

interface AuthContextType {
  user: User | null;
  vendor: VendorInfo | null;
  token: string | null;
  login: (token: string, user: User, vendor?: VendorInfo | null) => void;
  logout: () => void;
  updateUser: (user: User) => void;
  updateVendor: (vendor: VendorInfo | null) => void;
  refreshProfile: () => Promise<void>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [vendor, setVendor] = useState<VendorInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setVendor(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('vendor');
    sessionStorage.removeItem('ownerToken');
  }, []);

  const refreshProfile = useCallback(async () => {
    const curToken = localStorage.getItem('token');
    if (!curToken) return;
    try {
      const res = await api.get('/auth/profile', {
        headers: { Authorization: `Bearer ${curToken}` },
      });
      if (res.data?.success && res.data.user) {
        setUser(res.data.user);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        const nextVendor = res.data.vendor || null;
        setVendor(nextVendor);
        if (nextVendor) {
          localStorage.setItem('vendor', JSON.stringify(nextVendor));
        } else {
          localStorage.removeItem('vendor');
        }
      }
    } catch (err: any) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        logout();
      }
    }
  }, [logout]);

  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    const savedVendor = localStorage.getItem('vendor');

    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
        if (savedVendor) {
          setVendor(JSON.parse(savedVendor));
        }
      } catch {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('vendor');
      }
    }
    setIsLoading(false);

    if (savedToken) {
      refreshProfile();
    }
  }, [refreshProfile]);

  const login = (newToken: string, newUser: User, newVendor?: VendorInfo | null) => {
    setToken(newToken);
    setUser(newUser);
    const v = newVendor ?? null;
    setVendor(v);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
    if (v) {
      localStorage.setItem('vendor', JSON.stringify(v));
    } else {
      localStorage.removeItem('vendor');
    }
  };

  const updateUser = (newUser: User) => {
    setUser(newUser);
    localStorage.setItem('user', JSON.stringify(newUser));
  };

  const updateVendor = (newVendor: VendorInfo | null) => {
    setVendor(newVendor);
    if (newVendor) {
      localStorage.setItem('vendor', JSON.stringify(newVendor));
    } else {
      localStorage.removeItem('vendor');
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, vendor, token, login, logout, updateUser, updateVendor, refreshProfile, isLoading }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
