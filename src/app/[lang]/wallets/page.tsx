import { Coins, Fingerprint, Rocket, ShieldAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { PasskeyWallet } from "@/components/live/PasskeyWallet";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { idioma, metaPagina } from "@/lib/idioma-servidor";
import type { Lang } from "@/lib/i18n";

export async function generateMetadata() {
  return metaPagina("/wallets", {
    es: {
      title: "Wallets con passkey",
      description:
        "Demo real en la testnet de Stellar: crea una passkey, despliega una smart account de OpenZeppelin que solo ella controla, fondéala con XLM de prueba y firma un pago con tu huella o rostro.",
    },
    en: {
      title: "Passkey wallets",
      description:
        "A real demo on Stellar testnet: create a passkey, deploy an OpenZeppelin smart account that only it controls, fund it with test XLM and sign a payment with your fingerprint or face.",
    },
  });
}

type Paso = { icon: typeof Fingerprint; t: string; d: string; mas?: string };

const STEPS: Record<Lang, Paso[]> = {
  es: [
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
      d: "El patrocinador de Mongli.mou: una cuenta G de testnet en nuestro servidor (/api/v1/sponsor) que paga la comisión de desplegar la wallet y de cada pago, así que tu usuario no necesita XLM. Solo pone la comisión: no puede mover la wallet.",
    },
    {
      icon: ShieldAlert,
      t: "4. Cada pago lo firma tu huella",
      d: "El contrato verifica on-chain la firma WebAuthn antes de mover un solo stroop. Quien paga la comisión no puede mover tus fondos.",
    },
  ],
  en: [
    {
      icon: Fingerprint,
      t: "1. Your device creates the passkey",
      d: "WebAuthn generates a secp256r1 key; we only ever see the public one.",
      mas: "The private key stays on your phone or computer, or in your passkey manager (which can sync it, encrypted, across your devices).",
    },
    {
      icon: Rocket,
      t: "2. A smart account is deployed",
      d: "An OpenZeppelin account contract on Soroban, with your passkey as the signer.",
      mas: "Its C address is derived from the passkey id, so you can find it again.",
    },
    {
      icon: Coins,
      t: "3. Someone else pays the network fee",
      d: "The Mongli.mou sponsor: a testnet G account on our server (/api/v1/sponsor) that pays the fee for deploying the wallet and for each payment, so your users don't need XLM. It only adds the fee: it can't move the wallet.",
    },
    {
      icon: ShieldAlert,
      t: "4. Your fingerprint signs every payment",
      d: "The contract verifies the WebAuthn signature on-chain before moving a single stroop. Whoever pays the fee can't move your funds.",
    },
  ],
};

const SNIPPET_ES = `import { SmartAccountKit } from "smart-account-kit";

const kit = new SmartAccountKit({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  // Cuenta de OpenZeppelin (stellar-accounts v0.8.0), ya subida a testnet
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  // Verificador WebAuthn (secp256r1) ya desplegado en testnet
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  // El patrocinador de Mongli.mou paga las comisiones (o usa tu propio relayer)
  relayerUrl: "https://mongli-mou.vercel.app/api/v1/sponsor",
});

// Pide la passkey y despliega la wallet (dirección C…)
const { contractId } = await kit.createWallet("Mi app", "usuario-de-prueba", {
  autoSubmit: true,
});

// Pago firmado con la passkey: XLM nativo vía su contrato (SAC)
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const result = await kit.transfer(XLM, "G…destino", 10);
if (result.success) console.log(result.hash);`;

const SNIPPET_EN = `import { SmartAccountKit } from "smart-account-kit";

const kit = new SmartAccountKit({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  // OpenZeppelin account (stellar-accounts v0.8.0), already uploaded to testnet
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  // WebAuthn (secp256r1) verifier, already deployed on testnet
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  // In production: your relayer sponsors the fees
  relayerUrl: "https://your-relayer.example.com",
});

// Ask for the passkey and deploy the wallet (C… address)
const { contractId } = await kit.createWallet("My app", "test-user", {
  autoSubmit: true,
});

// Payment signed with the passkey: native XLM through its contract (SAC)
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const result = await kit.transfer(XLM, "G…destination", 10);
if (result.success) console.log(result.hash);`;

const TEXTO = {
  es: {
    eyebrow: "Wallets con passkey · Testnet",
    title: "Una wallet que se abre con tu huella.",
    lead: "No es un video ni una simulación: crea una passkey, despliega una smart account en la testnet de Stellar y firma un pago real de XLM de prueba. Sin contraseñas, frase semilla ni llaves de proveedor.",
    indice: { demo: "Demo", como: "Cómo funciona", codigo: "Código" },
    realTitulo: "Qué es real y qué no.",
    real: " La red, los contratos, las firmas y el explorador son los reales de la testnet de Stellar; el XLM es de prueba y no vale nada. La testnet se reinicia de vez en cuando y borra todas las cuentas. El kit no tiene auditoría independiente: esto no está listo para dinero real.",
    usamosResumen: "Qué usamos y cómo se reconecta",
    usamosA: "Usamos",
    usamosB:
      " 0.11.1 de Stellar y contratos de OpenZeppelin; sus autores advierten que el kit no tiene auditoría independiente. Para reconectar desde otro navegador dependemos del indexador público de testnet: si todavía no confirma cómo nació tu wallet, el kit no la conecta por seguridad.",
    comoEyebrow: "Cómo funciona",
    comoTitle: "Cuatro piezas, ninguna guarda tu llave.",
    comoLead: "La passkey firma, el contrato verifica y alguien más paga la comisión.",
    pestanas: "Cómo funciona la wallet",
    piezas: "Las 4 piezas",
    mas: "Más",
    codigo: "El código",
    codigoLead:
      "Así se ve con smart-account-kit. Con @mongli-mou/sdk/passkey es más corto: ya trae la testnet y el patrocinador de Mongli.mou como relayer.",
    snippet: SNIPPET_ES,
  },
  en: {
    eyebrow: "Passkey wallets · Testnet",
    title: "A wallet that opens with your fingerprint.",
    lead: "Not a video and not a simulation: create a passkey, deploy a smart account on Stellar testnet and sign a real payment in test XLM. No passwords, no seed phrase, no provider keys.",
    indice: { demo: "Demo", como: "How it works", codigo: "Code" },
    realTitulo: "What's real and what isn't.",
    real: " The network, the contracts, the signatures and the explorer are the real Stellar testnet ones; the XLM is test money with no value. Testnet is reset from time to time, which wipes every account. The kit has no independent audit: this is not ready for real money.",
    usamosResumen: "What we use and how reconnecting works",
    usamosA: "We use Stellar's",
    usamosB:
      " 0.11.1 and OpenZeppelin contracts; its authors warn that the kit has no independent audit. To reconnect from another browser we rely on the public testnet indexer: if it hasn't yet confirmed how your wallet was created, the kit won't connect it, for safety.",
    comoEyebrow: "How it works",
    comoTitle: "Four pieces, none of them holds your key.",
    comoLead: "The passkey signs, the contract verifies and someone else pays the fee.",
    pestanas: "How the wallet works",
    piezas: "The 4 pieces",
    mas: "More",
    codigo: "The code",
    codigoLead:
      "This is what it looks like with smart-account-kit. With @mongli-mou/sdk/passkey it's shorter: it already sets up testnet and the Mongli.mou sponsor as the relayer.",
    snippet: SNIPPET_EN,
  },
};

export default async function WalletsPage() {
  const lang = await idioma();
  const x = TEXTO[lang];
  return (
    <PageShell>
      <PageHero
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
      />

      <EnEstaPagina
        items={[
          { id: "demo", label: x.indice.demo },
          { id: "como-funciona", label: x.indice.como },
          { id: "codigo", label: x.indice.codigo },
        ]}
      />

      <Section id="demo" className="pt-5 md:pt-8">
        <PasskeyWallet />
        <div className="mt-4 rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <p>
            <strong className="text-ink">{x.realTitulo}</strong>
            {x.real}
          </p>
          <Detalle resumen={x.usamosResumen} className="mt-2">
            <p>
              {x.usamosA}{" "}
              <a
                href="https://github.com/stellar/smart-account-kit"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink underline underline-offset-4"
              >
                smart-account-kit
              </a>
              {x.usamosB}
            </p>
          </Detalle>
        </div>
      </Section>

      <Section id="como-funciona" className="pb-20 pt-0 md:pb-24 md:pt-0">
        <SectionHead
          eyebrow={x.comoEyebrow}
          title={x.comoTitle}
          lead={x.comoLead}
        />
        {/* #codigo envuelve las pestañas (visible al cargar) y coincide con el id de la pestaña: abre «El código». */}
        <div id="codigo" className="scroll-mt-36">
          <Pestanas
            etiqueta={x.pestanas}
            tabs={[
              {
                id: "piezas",
                label: x.piezas,
                contenido: (
                  <ol className="grid gap-3 sm:grid-cols-2">
                    {STEPS[lang].map((s) => {
                      const Icon = s.icon;
                      return (
                        <li key={s.t} className="rounded-2xl border border-line bg-surface/85 p-4 sm:p-5">
                          <h3 className="flex items-start gap-2.5 font-semibold text-ink">
                            <Icon className="mt-0.5 size-5 shrink-0 text-banana-fg" aria-hidden />
                            {s.t}
                          </h3>
                          <p className="mt-1.5 text-sm text-muted">{s.d}</p>
                          {s.mas && (
                            <Detalle resumen={x.mas} className="mt-1">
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
                label: x.codigo,
                contenido: (
                  <div>
                    <p className="mb-3 text-sm text-muted">{x.codigoLead}</p>
                    <CodeBlock code={x.snippet} lang="ts" title="wallet.ts" />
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
