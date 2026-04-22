import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";

/**
 * En rutas de cliente: si el usuario es administrador, lo redirige al panel unico.
 */
export function useStaffRedirect() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (roles.includes("admin")) navigate({ to: "/admin" });
  }, [roles, loading, navigate]);
}

export function isStaff(roles: string[]) {
  return roles.includes("admin");
}
