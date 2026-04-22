import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/logistics")({
  component: LegacyLogisticsRedirect,
});

function LegacyLogisticsRedirect() {
  const navigate = useNavigate();

  useEffect(() => {
    navigate({ to: "/admin", replace: true });
  }, [navigate]);

  return <p className="p-8 text-sm text-muted-foreground">Redirigiendo al panel de administracion...</p>;
}
