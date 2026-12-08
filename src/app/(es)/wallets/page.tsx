import type { Metadata } from "next";
import { Coins, Fingerprint, Rocket, ShieldAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { PasskeyWallet } from "@/components/live/PasskeyWallet";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";

export const metadata: Metadata = {
  title: "Wallets con passkey",
  description:
    "Demo real en la testnet de Stellar: crea una passkey, despliega una smart account de OpenZeppelin que solo ella controla, fondéala con XLM de prueba y firma un pago con tu huella o rostro.",
  alternates: { canonical: "/wallets" },
};

const STEPS: { icon: typeof Fingerprint; t: string; d: string; mas?: string }[] = [
  {
    icon: Fingerprint,
    t: "1. Tu dispositivo crea la passkey",
    d: "WebAuthn genera una llave secp256r1; nosotros solo vemos la pública.",
    mas: "La llave privada se queda en tu teléfono o computadora, o en tu gestor de passkeys (que puede sincronizarla cifrada entre tus dispositivos).",
  },
  {
    icon: Rocket,
    t: "2. Se despliega una smart account",
    d: "Un contrato de cuenta de OpenZeppelin en Soroban, con tu passkey como firmante.",
    mas: "Su dirección C se deriva del id de la passkey, así la puedes volver a encontrar.",
  },
  {
    icon: Coins,
    t: "3. Alguien paga la comisión de red",
    d: "En esta demo, una cuenta G de prueba creada en tu navegador con Friendbot. En producción, un relayer (fee sponsoring): tu usuario no necesita XLM.",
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
        lead="No es un video ni una simulación: crea una passkey, despliega una smart account en la testnet de Stellar y firma un pago real de XLM de prueba. Sin contraseñas, frase semilla ni llaves de proveedor."
      />

      <EnEstaPagina
        items={[
          { id: "demo", label: "Demo" },
          { id: "como-funciona", label: "Cómo funciona" },
          { id: "codigo", label: "Código" },
        ]}
      />

      <Section id="demo" className="pt-5 md:pt-8">
        <PasskeyWallet />
        <div className="mt-4 rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <p>
            <strong className="text-ink">Qué es real y qué no.</strong> La red, los contratos, las firmas y el explorador son los reales
            de la testnet de Stellar; el XLM es de prueba y no vale nada. La testnet se reinicia de vez en cuando y borra todas las
            cuentas. El kit no tiene auditoría independiente: esto no está listo para dinero real.
          </p>
          <Detalle resumen="Qué usamos y cómo se reconecta" className="mt-2">
            <p>
              Usamos{" "}
              <a
                href="https://github.com/stellar/smart-account-kit"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink underline underline-offset-4"
              >
                smart-account-kit
              </a>{" "}
              0.11.0 de Stellar y contratos de OpenZeppelin; sus autores advierten que el kit no tiene auditoría independiente. Para
              reconectar desde otro navegador dependemos del indexador público de testnet: si todavía no confirma cómo nació tu
              wallet, el kit no la conecta por seguridad.
            </p>
          </Detalle>
        </div>
      </Section>

      <Section id="como-funciona" className="pb-20 pt-0 md:pb-24 md:pt-0">
        <SectionHead
          eyebrow="Cómo funciona"
          title="Cuatro piezas, ninguna guarda tu llave."
          lead="La passkey firma, el contrato verifica y alguien más paga la comisión."
        />
        {/* #codigo envuelve las pestañas (visible al cargar) y coincide con el id de la pestaña: abre «El código». */}
        <div id="codigo" className="scroll-mt-36">
          <Pestanas
            etiqueta="Cómo funciona la wallet"
            tabs={[
              {
                id: "piezas",
                label: "Las 4 piezas",
                contenido: (
                  <ol className="grid gap-3 sm:grid-cols-2">
                    {STEPS.map((s) => {
                      const Icon = s.icon;
                      return (
                        <li key={s.t} className="rounded-2xl border border-line bg-surface/85 p-4 sm:p-5">
                          <h3 className="flex items-start gap-2.5 font-semibold text-ink">
                            <Icon className="mt-0.5 size-5 shrink-0 text-banana-fg" aria-hidden />
                            {s.t}
                          </h3>
                          <p className="mt-1.5 text-sm text-muted">{s.d}</p>
                          {s.mas && (
                            <Detalle resumen="Más" className="mt-1">
                              <p>{s.mas}</p>
                            </Detalle>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                ),
              },
              {
                id: "codigo",
                label: "El código",
                contenido: (
                  <div>
                    <p className="mb-3 text-sm text-muted">
                      Así se ve con smart-account-kit. En la demo cambiamos el relayer por la cuenta de comisiones de prueba; el resto es
                      igual.
                    </p>
                    <CodeBlock code={SNIPPET} lang="ts" title="wallet.ts" />
                  </div>
                ),
              },
            ]}
          />
        </div>
      </Section>
    </PageShell>
  );
}
