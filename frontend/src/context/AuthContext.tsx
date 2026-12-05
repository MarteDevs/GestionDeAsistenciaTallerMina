import React, { createContext, useContext, useState, useEffect } from 'react';

export interface Usuario {
  id: number;
  email: string;
  username?: string | null;
  nombres: string;
  rol: 'ADMIN' | 'SUPERVISOR' | 'SECRETARIA' | 'TRABAJADOR';
}

interface AuthContextType {
  usuario: Usuario | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (token: string, usuario: Usuario) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function decodeJwtPayload(token: string): any | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64Url = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64Url.length % 4)) % 4;
    const base64 = base64Url + '='.repeat(padLength);
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const logout = () => {
    setToken(null);
    setUsuario(null);
    localStorage.removeItem('mina_token');
    localStorage.removeItem('mina_usuario');
  };

  useEffect(() => {
    const savedToken = localStorage.getItem('mina_token');
    const savedUser = localStorage.getItem('mina_usuario');
    if (savedToken && savedUser) {
      try {
        const payload = decodeJwtPayload(savedToken);
        if (payload?.exp && payload.exp * 1000 < Date.now()) {
          logout();
          return;
        }
        const parsedUser: Usuario = JSON.parse(savedUser);
        setToken(savedToken);
        setUsuario(parsedUser);

        // Validar estado y rol actualizado contra el servidor sin bloquear UI
        fetch('/api/auth/perfil', {
          headers: { Authorization: `Bearer ${savedToken}` },
        })
          .then(async (res) => {
            if (res.status === 401 || res.status === 403) {
              logout();
              return;
            }
            if (res.ok) {
              const json = await res.json();
              if (json.success && json.data) {
                const updated: Usuario = {
                  id: json.data.id,
                  email: json.data.email,
                  username: json.data.username,
                  nombres: json.data.nombres,
                  rol: json.data.rol,
                };
                setUsuario(updated);
                localStorage.setItem('mina_usuario', JSON.stringify(updated));
              }
            }
          })
          .catch(() => {
            // Fallo de red temporal: conservar sesión local
          });
      } catch {
        logout();
      }
    }

    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  const login = (newToken: string, newUsuario: Usuario) => {
    setToken(newToken);
    setUsuario(newUsuario);
    localStorage.setItem('mina_token', newToken);
    localStorage.setItem('mina_usuario', JSON.stringify(newUsuario));
  };

  return (
    <AuthContext.Provider
      value={{
        usuario,
        token,
        isAuthenticated: !!token && !!usuario,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
};
