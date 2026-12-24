# Tablero del equipo

Página estática (sin dependencias) con las tareas del Instaward: https://mongli-equipo.vercel.app

- **Datos:** `tareas.json`. Para marcar una tarea, cambia su `status` (`todo`, `doing`, `waiting`, `done`), pon `done` con la fecha y actualiza `updated`. Las metas sin `live` se cambian en `metrics[].current`.
- **En vivo:** las wallets y transacciones del patrocinador se leen de Horizon (testnet) desde el navegador.
- **Idioma:** español por defecto; inglés con el botón EN o `#lang=en`. Los filtros quedan en el enlace.
- **Probar en local:** `python3 -m http.server 3021 --directory equipo` y abrir http://127.0.0.1:3021.
- **Publicar:** es un proyecto aparte en Vercel (`mongli-equipo`, cuenta personal del equipo). Desde esta carpeta: `vercel deploy --prod`.
- No poner correos, datos fiscales, de KYC ni de la wallet: la página es pública (con `noindex`).
