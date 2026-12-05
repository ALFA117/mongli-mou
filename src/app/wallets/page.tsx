import type { Metadata } from "next";
import { Coins, Fingerprint, Rocket, ShieldAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { PasskeyWallet } from "@/components/live/PasskeyWallet";

export const metadata: Metadata = {
  title: "Wallets con passkey",
  description:
    "Demo real en la testnet de Stellar: crea una passkey, despliega una smart account de OpenZeppelin que solo ella controla, fondéala con XLM de prueba y firma un pago con tu huella o rostro.",
  alternates: { canonical: "/wallets" },
};

const STEPS = [
  {
    icon: Fingerprint,
    t: "1. Tu dispositivo crea la passkey",
    d: "WebAuthn genera una llave secp256r1 en tu teléfono o computadora. La llave privada se queda ahí o en tu gestor de passkeys (que puede sincronizarla cifrada entre tus dispositivos); nosotros solo vemos la pública.",
  },
  {
    icon: Rocket,
    t: "2. Se despliega una smart account",
    d: "Un contrato de cuenta de OpenZeppelin en Soroban, con tu passkey como firmante. Su dirección C se deriva del id de la passkey, así la puedes volver a encontrar.",
  },
  {
    icon: Coins,
    t: "3. Alguien paga la comisión de red",
    d: "En esta demo, una cuenta G de prueba creada en tu navegador con Friendbot. En producción la paga un relayer (fee sponsoring), sin que tu usuario tenga XLM.",
  },
  {
    icon: ShieldAlert,
    t: "4. Cada pago lo firma tu huella",
    d: "El contrato verifica on-chain la firma WebAuthn antes de mover un solo stroop. Quien paga la comisión no puede mover tus fondos.",
  },
];

const SNIPPET = `import { SmartAccountKit } from "smart-account-kit";

const kit = new SmartAccountKit({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  // Cuenta de OpenZeppelin (stellar-accounts v0.8.0), ya subida a testnet
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  // Verificador WebAuthn (secp256r1) ya desplegado en testnet
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  // En producción: tu relayer patrocina las comisiones
  relayerUrl: "https://tu-relayer.example.com",
});

// Pide la passkey y despliega la wallet (dirección C…)
const { contractId } = await kit.createWallet("Mi app", "usuario-de-prueba", {
  autoSubmit: true,
});

// Pago firmado con la passkey: XLM nativo vía su contrato (SAC)
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const result = await kit.transfer(XLM, "G…destino", 10);
if (result.success) console.log(result.hash);`;

export default function WalletsPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Wallets con passkey · Testnet"
        title="Una wallet que se abre con tu huella."
        lead="Esto no es un video ni una simulación: crea una passkey, despliega una smart account en la testnet de Stellar y firma un pago real de XLM de prueba. Sin contraseñas, sin frase semilla y sin llaves de proveedor."
      />

      <Section id="demo" className="pt-4 md:pt-6">
        <PasskeyWallet />
        <p className="mt-4 rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <strong className="text-ink">Qué es real y qué no.</strong> La red, los contratos, las firmas y el explorador son los
          reales de la testnet de Stellar; el XLM es de prueba y no vale nada. La testnet se reinicia de vez en cuando y
          borra todas las cuentas. Usamos{" "}
          <a
            href="https://github.com/stellar/smart-account-kit"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-ink underline underline-offset-4"
          >
            smart-account-kit
          </a>{" "}
          0.11.0 de Stellar y contratos de OpenZeppelin; sus autores advierten que el kit no tiene auditoría independiente,
          así que esto no está listo para dinero real. Para reconectar desde otro navegador dependemos del indexador público
          de testnet: si todavía no confirma cómo nació tu wallet, el kit no la conecta por seguridad.
        </p>
      </Section>

      <Section id="como-funciona" className="pt-0 md:pt-0">
        <SectionHead
          eyebrow="Cómo funciona"
          title="Cuatro piezas, ninguna guarda tu llave."
          lead="La passkey firma, el contrato verifica y alguien más paga la comisión. Así tus usuarios no necesitan XLM ni frases semilla."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <article key={s.t} className="rounded-2xl border border-line bg-surface/85 p-6">
                <Icon className="size-5 text-banana-fg" aria-hidden />
                <h3 className="text-h3 mt-4 text-ink">{s.t}</h3>
                <p className="mt-2 text-[15px] text-muted">{s.d}</p>
              </article>
            );
          })}
        </div>
      </Section>

      <Section id="codigo" className="pb-28 pt-0 md:pt-0">
        <SectionHead
          eyebrow="El código"
          title="Lo mismo, en tu app."
          lead="Así se ve con smart-account-kit. En la demo cambiamos el relayer por la cuenta de comisiones de prueba; el resto es igual."
        />
        <CodeBlock code={SNIPPET} lang="ts" title="wallet.ts" />
      </Section>
    </PageShell>
  );
}
