/* Textos del botón para reclamar con Freighter, en inglés y español. Freighter cambió de nombre a Varial: se dicen los
   dos para que la persona reconozca la extensión que tiene o la que va a encontrar en la tienda. */

import type { Lang } from "@/lib/i18n";
import type { Accion, Motivo } from "@/lib/reclamar/logica";
import type { Paso } from "@/lib/reclamar/flujo";

/** Datos que completan un aviso. Las cuentas llegan ya recortadas. */
export type Datos = { destino: string; activa?: string; asset: string };
type Aviso = { titulo: string; texto: string };

type Textos = {
  boton: string;
  nota: string;
  acciones: Record<Accion, string>;
  otraVez: string;
  dejar: string;
  pasos: Record<Paso, string>;
  lento: Partial<Record<Paso, string>>;
  listo: string;
  listoTexto: (trustline: boolean) => string;
  verTx: string;
  txEnviada: string;
  txCobro: string;
  detalle: string;
  sitio: string;
  aMano: string;
  avisos: Record<Motivo, (d: Datos) => Aviso>;
};

export const TEXTOS: Record<Lang, Textos> = {
  es: {
    boton: "Reclamar con Freighter",
    nota: "Necesitas la extensión Freighter (ahora se llama Varial) en un navegador de computadora. Ella firma; esta página solo ve tu dirección pública.",
    acciones: {
      reclamar: "Reclamar con Freighter",
      trustline: "Agregar USDC y reclamar",
      fondear: "Fondear con XLM de prueba y reclamar",
      revisar: "Revisar otra vez",
      recargar: "Recargar la página",
    },
    otraVez: "Intentar de nuevo",
    dejar: "Dejar de esperar",
    pasos: {
      conectando: "Conectando con Freighter. Si te pide permiso, apruébalo.",
      revisando: "Revisando el saldo y tu cuenta en testnet…",
      fondeando: "Creando tu cuenta en testnet con Friendbot…",
      firmando: "Revisa la transacción en Freighter y fírmala.",
      enviando: "Enviando a testnet…",
      confirmando: "Se perdió la respuesta de la red. Tu transacción pudo entrar: la estamos buscando, no hace falta firmar otra.",
    },
    lento: {
      conectando: "¿No ves la ventana? Abre Freighter desde el ícono de extensiones del navegador.",
      firmando: "¿No ves la ventana? Abre Freighter desde el ícono de extensiones. Si dejas pasar unos 3 minutos, habrá que firmar de nuevo.",
      revisando: "Horizon de testnet va lento. Seguimos esperando.",
      fondeando: "Friendbot va lento. Seguimos esperando.",
      enviando: "La testnet va lenta. No cierres la página: seguimos esperando la respuesta.",
      confirmando: "Puede tardar unos 3 minutos: hasta que la transacción venza no podemos asegurar que no entró.",
    },
    listo: "Reclamado",
    listoTexto: (trustline) =>
      trustline
        ? "El saldo de prueba ya está en tu cuenta de testnet. En la misma transacción se agregó la trustline al USDC de prueba."
        : "El saldo de prueba ya está en tu cuenta de testnet.",
    verTx: "Ver la transacción en stellar.expert",
    txEnviada: "Transacción enviada",
    txCobro: "Transacción que lo cobró",
    detalle: "Detalle",
    sitio: "Instalar desde el sitio oficial (varialwallet.com)",
    aMano: "Reclamarlo a mano en Stellar Laboratory",
    avisos: {
      sin_freighter: () => ({
        titulo: "No encontramos Freighter en este navegador",
        texto:
          "Instala la extensión (ahora se llama Varial) desde su sitio oficial, crea o importa ahí tu cuenta y recarga esta página. En el teléfono no hay extensión: abre este enlace en una computadora. Abajo están los pasos para hacerlo a mano.",
      }),
      red_equivocada: () => ({
        titulo: "Freighter está en otra red",
        texto: "Este saldo es de prueba. Cambia Freighter a Testnet y vuelve a intentar. No se firmó nada.",
      }),
      cuenta_equivocada: (d) => ({
        titulo: "Freighter tiene activa otra cuenta",
        texto: `${d.activa ? `La cuenta activa es ${d.activa}. ` : ""}Este saldo solo lo puede reclamar ${d.destino}. Cambia de cuenta en Freighter y vuelve a intentar.`,
      }),
      cancelado: () => ({ titulo: "Cancelaste en Freighter", texto: "No se envió nada. El saldo sigue ahí y puedes intentarlo cuando quieras." }),
      error_freighter: () => ({
        titulo: "Freighter no pudo completar la solicitud",
        texto: "No se envió nada. Desbloquea la extensión y vuelve a intentar; si sigue igual, recarga la página.",
      }),
      firma_invalida: () => ({
        titulo: "La firma no sirve para esta transacción",
        texto: "No se reclamó nada. Revisa que Freighter esté en Testnet y con la cuenta destino, y vuelve a intentar.",
      }),
      sin_fondear: () => ({
        titulo: "Tu cuenta todavía no existe en testnet",
        texto: "Friendbot, el servicio de la testnet, la crea gratis con XLM de prueba. Solo le mandamos tu dirección pública.",
      }),
      sin_reserva: () => ({
        titulo: "A tu cuenta le falta XLM de prueba",
        texto: "La red pide XLM libre para la comisión y, si se agrega una trustline, 0.5 XLM que quedan apartados. Manda XLM de prueba a esta cuenta y vuelve a intentar.",
      }),
      falta_trustline: () => ({
        titulo: "Tu cuenta aún no acepta USDC de prueba",
        texto:
          "Para recibirlo hace falta una trustline al USDC de prueba de Circle. Podemos agregarla en la misma transacción: entran las dos cosas o ninguna. Aparta 0.5 XLM de prueba de tu cuenta mientras exista.",
      }),
      trustline_llena: (d) => ({
        titulo: `Tu cuenta no puede recibir más ${d.asset}`,
        texto: "Este saldo pasa el límite de tu trustline. Súbelo en tu wallet y vuelve a intentar.",
      }),
      trustline_no_autorizada: (d) => ({
        titulo: `El emisor no autoriza ${d.asset} en tu cuenta`,
        texto: "Tu trustline existe pero está bloqueada por el emisor, así que la red no deja recibir el saldo.",
      }),
      vencido: () => ({ titulo: "El saldo ya venció", texto: "La cuenta destino ya no lo puede reclamar. Pide a quien te lo mandó que te envíe otro." }),
      ya_reclamado: () => ({ titulo: "Este saldo ya se reclamó", texto: "Ya está en la cuenta destino. No hay nada más que hacer." }),
      recuperado: () => ({ titulo: "Este saldo ya no está disponible", texto: "Venció y la cuenta de Mongli.mou lo recuperó." }),
      no_coincide: () => ({
        titulo: "El saldo de la red no es el que muestra esta página",
        texto: "Por seguridad no pedimos ninguna firma. Avisa a quien te mandó el enlace.",
      }),
      firma_tardia: () => ({ titulo: "La firma llegó tarde", texto: "La transacción venció antes de enviarse y no se reclamó nada. Vuelve a intentar y firma en menos de 3 minutos." }),
      secuencia: () => ({
        titulo: "Tu cuenta hizo otra transacción al mismo tiempo",
        texto: "Esta ya no era válida y no se reclamó nada. Vuelve a intentar: la armamos de nuevo.",
      }),
      rechazada: () => ({ titulo: "La red rechazó la transacción", texto: "No se reclamó nada. Vuelve a intentar en unos segundos." }),
      quiza: () => ({
        titulo: "Todavía no sabemos si se reclamó",
        texto: "La transacción se envió, pero no logramos leer la respuesta. No firmes otra: revisa otra vez en un momento.",
      }),
      no_salio: () => ({ titulo: "La transacción no entró", texto: "Ya venció sin que la red la aceptara, así que es seguro intentar de nuevo." }),
      saturada: () => ({ titulo: "La testnet está saturada", texto: "No se reclamó nada. Espera un minuto y vuelve a intentar." }),
      horizon: () => ({ titulo: "No pudimos leer la testnet", texto: "Horizon no respondió bien. Este intento no reclamó nada. Revisa tu conexión y vuelve a intentar." }),
      friendbot: () => ({ titulo: "Friendbot no creó la cuenta", texto: "A veces se satura. Espera un minuto y vuelve a intentar." }),
      sin_codigo: () => ({ titulo: "Algo falló en esta página", texto: "No se envió nada. Revisa tu conexión y recarga la página." }),
    },
  },
  en: {
    boton: "Claim with Freighter",
    nota: "You need the Freighter extension (now called Varial) in a desktop browser. It does the signing; this page only sees your public address.",
    acciones: {
      reclamar: "Claim with Freighter",
      trustline: "Add USDC and claim",
      fondear: "Fund with test XLM and claim",
      revisar: "Check again",
      recargar: "Reload the page",
    },
    otraVez: "Try again",
    dejar: "Stop waiting",
    pasos: {
      conectando: "Connecting to Freighter. If it asks for permission, approve it.",
      revisando: "Checking the balance and your account on testnet…",
      fondeando: "Creating your account on testnet with Friendbot…",
      firmando: "Review the transaction in Freighter and sign it.",
      enviando: "Submitting to testnet…",
      confirmando: "We lost the network's response. Your transaction may have gone through: we're looking for it, no need to sign another one.",
    },
    lento: {
      conectando: "Can't see the window? Open Freighter from your browser's extensions icon.",
      firmando: "Can't see the window? Open Freighter from the extensions icon. After about 3 minutes you'd have to sign again.",
      revisando: "Testnet Horizon is slow. Still waiting.",
      fondeando: "Friendbot is slow. Still waiting.",
      enviando: "Testnet is slow. Don't close the page: we're still waiting for the response.",
      confirmando: "This can take about 3 minutes: until the transaction expires we can't be sure it didn't go through.",
    },
    listo: "Claimed",
    listoTexto: (trustline) =>
      trustline
        ? "The test balance is now in your testnet account. The trustline to test USDC was added in the same transaction."
        : "The test balance is now in your testnet account.",
    verTx: "View the transaction on stellar.expert",
    txEnviada: "Submitted transaction",
    txCobro: "Transaction that claimed it",
    detalle: "Detail",
    sitio: "Install from the official site (varialwallet.com)",
    aMano: "Claim it by hand in Stellar Laboratory",
    avisos: {
      sin_freighter: () => ({
        titulo: "We couldn't find Freighter in this browser",
        texto:
          "Install the extension (now called Varial) from its official site, create or import your account there and reload this page. Phones have no extension: open this link on a computer. The steps to do it by hand are below.",
      }),
      red_equivocada: () => ({
        titulo: "Freighter is on another network",
        texto: "This is a test balance. Switch Freighter to Testnet and try again. Nothing was signed.",
      }),
      cuenta_equivocada: (d) => ({
        titulo: "Freighter has another account active",
        texto: `${d.activa ? `The active account is ${d.activa}. ` : ""}Only ${d.destino} can claim this balance. Switch accounts in Freighter and try again.`,
      }),
      cancelado: () => ({ titulo: "You cancelled in Freighter", texto: "Nothing was submitted. The balance is still there and you can try whenever you like." }),
      error_freighter: () => ({
        titulo: "Freighter couldn't complete the request",
        texto: "Nothing was submitted. Unlock the extension and try again; if nothing changes, reload the page.",
      }),
      firma_invalida: () => ({
        titulo: "The signature doesn't match this transaction",
        texto: "Nothing was claimed. Check that Freighter is on Testnet with the destination account and try again.",
      }),
      sin_fondear: () => ({
        titulo: "Your account doesn't exist on testnet yet",
        texto: "Friendbot, the testnet's own service, creates it for free with test XLM. We only send it your public address.",
      }),
      sin_reserva: () => ({
        titulo: "Your account needs more test XLM",
        texto: "The network needs free XLM for the fee and, if a trustline is added, 0.5 XLM that stays set aside. Send test XLM to this account and try again.",
      }),
      falta_trustline: () => ({
        titulo: "Your account doesn't accept test USDC yet",
        texto:
          "Receiving it takes a trustline to Circle's test USDC. We can add it in the same transaction: either both things happen or neither does. It sets aside 0.5 test XLM from your account while it exists.",
      }),
      trustline_llena: (d) => ({
        titulo: `Your account can't receive more ${d.asset}`,
        texto: "This balance goes over your trustline's limit. Raise it in your wallet and try again.",
      }),
      trustline_no_autorizada: (d) => ({
        titulo: `The issuer doesn't authorize ${d.asset} in your account`,
        texto: "Your trustline exists but the issuer has blocked it, so the network won't let you receive the balance.",
      }),
      vencido: () => ({ titulo: "The balance has expired", texto: "The destination account can no longer claim it. Ask the sender for a new one." }),
      ya_reclamado: () => ({ titulo: "This balance was already claimed", texto: "It's already in the destination account. Nothing else to do." }),
      recuperado: () => ({ titulo: "This balance is no longer available", texto: "It expired and the Mongli.mou account reclaimed it." }),
      no_coincide: () => ({
        titulo: "The balance on the network isn't the one shown here",
        texto: "To be safe, we didn't ask for a signature. Tell whoever sent you the link.",
      }),
      firma_tardia: () => ({ titulo: "The signature came too late", texto: "The transaction expired before it was submitted and nothing was claimed. Try again and sign within 3 minutes." }),
      secuencia: () => ({
        titulo: "Your account sent another transaction at the same time",
        texto: "This one was no longer valid and nothing was claimed. Try again: we'll build it anew.",
      }),
      rechazada: () => ({ titulo: "The network rejected the transaction", texto: "Nothing was claimed. Try again in a few seconds." }),
      quiza: () => ({
        titulo: "We don't know yet whether it was claimed",
        texto: "The transaction was submitted but we couldn't read the response. Don't sign another one: check again in a moment.",
      }),
      no_salio: () => ({ titulo: "The transaction didn't go through", texto: "It expired without being accepted by the network, so it's safe to try again." }),
      saturada: () => ({ titulo: "Testnet is overloaded", texto: "Nothing was claimed. Wait a minute and try again." }),
      horizon: () => ({ titulo: "We couldn't read testnet", texto: "Horizon didn't respond properly. This attempt claimed nothing. Check your connection and try again." }),
      friendbot: () => ({ titulo: "Friendbot didn't create the account", texto: "It gets overloaded sometimes. Wait a minute and try again." }),
      sin_codigo: () => ({ titulo: "Something failed on this page", texto: "Nothing was submitted. Check your connection and reload the page." }),
    },
  },
};
