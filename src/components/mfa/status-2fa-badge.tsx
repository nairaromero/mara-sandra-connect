import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Selo de 2FA ("2FA" ativa / "sem 2FA") — compartilhado por /equipe e /parceiros. */
export function Status2faBadge({ tem }: { tem: boolean }) {
  return tem ? (
    <Badge variant="outline" className="text-xs border-emerald-300 text-emerald-700">
      <ShieldCheck className="h-3 w-3 mr-1" />
      2FA
    </Badge>
  ) : (
    <Badge variant="outline" className="text-xs border-amber-300 text-amber-700">
      sem 2FA
    </Badge>
  );
}
