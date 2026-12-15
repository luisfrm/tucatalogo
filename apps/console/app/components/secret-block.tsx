import { Button, Input } from "@tucatalogo/ui";
import { useState } from "react";
import { encode } from "uqr";

/**
 * One-time 2FA setup secrets (QR code, Base32 secret, TOTP URI, and backup codes).
 * Never persisted to localStorage, sessionStorage, or cookies.
 */

function useCopy() {
  const [copied, setCopied] = useState(false);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return { copied, copy };
}

export function CopyField({
  id = "totp-uri",
  label,
  value,
  hint,
}: {
  id?: string;
  label: string;
  value: string;
  hint?: string;
}) {
  const { copied, copy } = useCopy();

  return (
    <div className="grid gap-1.5">
      <label
        htmlFor={id}
        className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted"
      >
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          readOnly
          value={value}
          className="font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button type="button" variant="secondary" size="sm" onClick={() => void copy(value)}>
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      {hint ? <p className="text-xs text-text-muted">{hint}</p> : null}
    </div>
  );
}

function buildQrSvgPath(uri: string): { size: number; path: string } {
  const qr = encode(uri, { ecc: "M", border: 2 });
  let path = "";
  for (let y = 0; y < qr.size; y += 1) {
    const row = qr.data[y];
    if (!row) continue;
    for (let x = 0; x < qr.size; x += 1) {
      if (row[x]) path += `M${x},${y}h1v1h-1z`;
    }
  }
  return { size: qr.size, path };
}

export function TotpSetupBlock({
  totpUri,
  secret,
  issuer,
  account,
}: {
  totpUri: string;
  secret: string;
  issuer: string;
  account: string;
}) {
  const { size, path } = buildQrSvgPath(totpUri);

  return (
    <div className="grid gap-4 rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-4">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <div className="shrink-0 rounded-[var(--radius-md)] border border-border bg-white p-2 shadow-[var(--shadow-sm)]">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`Código QR de verificación en dos pasos para ${account}`}
            className="size-40 block"
            shapeRendering="crispEdges"
          >
            <rect width={size} height={size} fill="#ffffff" />
            <path d={path} fill="#000000" />
          </svg>
        </div>

        <div className="grid gap-2 text-sm text-text-muted">
          <p className="font-semibold text-text">1. Escanea el código QR o ingresa la clave</p>
          <p className="text-xs leading-relaxed">
            Compatible con <strong>Microsoft Authenticator</strong>, Google Authenticator,
            1Password, Bitwarden y Aegis.
          </p>
          <p className="text-xs leading-relaxed">
            En <strong>Microsoft Authenticator</strong> toca{" "}
            <span className="font-medium text-text">+</span> y elige{" "}
            <span className="font-medium text-text">Otra cuenta (Google, Facebook, etc.)</span>{" "}
            para escanear el QR, o selecciona ingresar el código manualmente con la cuenta y clave
            secreta de abajo.
          </p>
          <p className="text-xs text-text-muted">
            Emisor: <strong className="text-text">{issuer}</strong> · Cuenta:{" "}
            <strong className="text-text">{account}</strong>
          </p>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border pt-3">
        <CopyField
          id="totp-secret"
          label="Clave secreta (entrada manual)"
          value={secret}
          hint="Usa esta clave Base32 de 32 caracteres si prefieres agregar la cuenta manualmente."
        />
        <CopyField
          id="totp-uri"
          label="URI TOTP"
          value={totpUri}
          hint="Para gestores de contraseñas que admiten enlaces otpauth:// directamente."
        />
      </div>
    </div>
  );
}

export function BackupCodes({ codes }: { codes: string[] }) {
  const { copied, copy } = useCopy();
  const joined = codes.join("\n");

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
          Códigos de respaldo
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void copy(joined)}>
          {copied ? "Copiados" : "Copiar todos"}
        </Button>
      </div>
      <ul className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3 font-mono text-xs sm:grid-cols-2">
        {codes.map((code, index) => (
          <li key={`${index}-${code}`} className="select-all">
            {code}
          </li>
        ))}
      </ul>
      <p className="text-xs font-medium text-warning">
        Guárdalos ahora. No volverás a verlos y cada uno sirve una sola vez si pierdes acceso a tu
        app autenticadora.
      </p>
    </div>
  );
}
