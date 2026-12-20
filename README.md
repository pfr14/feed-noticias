# Mini RSS.app — Feeds RSS Locales (Costo \$0)

Reemplazo 100% gratuito de **RSS.app** usando **Node.js + GitHub Actions + GitHub Pages**.
Se actualiza automáticamente en la nube **cada 30 minutos** sin que tu computadora esté prendida y genera feeds RSS 2.0 estándar compatibles con **Make**, incluyendo:

- **Título** (`{{1.title}}`)
- **Link original** (`{{1.url}}`)
- **Fecha de publicación** (`{{1.dateCreated}}` / `{{1.dateUpdated}}`)
- **Medio / Autor** (`{{1.author}}` — ej. `BHInfo`, `La Nueva`, `BVC Noticias`…)
- **Imagen destacada** (`{{1.enclosures[].url}}` y `media:content`)
- **Texto completo y limpio del artículo** (`{{1.description}}` y `{{1.summary}}`)

---

## Feeds generados automáticamente

Una vez activado GitHub Pages, vas a tener un panel visual en:
`https://<TU-USUARIO>.github.io/<TU-REPO>/`

Y un archivo `.xml` independiente para cada escenario de Make (más uno combinado):

| Medio | Archivo RSS |
|---|---|
| **BVC Noticias** (Local) | `https://<TU-USUARIO>.github.io/<TU-REPO>/bvc-noticias.xml` |
| **BHInfo** (Actualidad) | `https://<TU-USUARIO>.github.io/<TU-REPO>/bhinfo.xml` |
| **La Nueva** (La Ciudad) | `https://<TU-USUARIO>.github.io/<TU-REPO>/la-nueva.xml` |
| **Frente a Cano** (Locales) | `https://<TU-USUARIO>.github.io/<TU-REPO>/frente-a-cano.xml` |
| **Monte Hermoso** (Noticias) | `https://<TU-USUARIO>.github.io/<TU-REPO>/monte-hermoso.xml` |
| **Canal Siete** (C7 Bahía) | `https://<TU-USUARIO>.github.io/<TU-REPO>/canal-siete.xml` |
| **La Brújula 24** (Últimas noticias) | `https://<TU-USUARIO>.github.io/<TU-REPO>/la-brujula-24.xml` |
| **Noticias Radio Reflejos** (Municipales / Tornquist) | `https://<TU-USUARIO>.github.io/<TU-REPO>/tornquist.xml` |
| **Todos juntos (combinado)** | `https://<TU-USUARIO>.github.io/<TU-REPO>/feed.xml` |

---

## Guía paso a paso para subirlo a GitHub (desde cero)

### Paso 1: Crear un repositorio público en GitHub
1. Entrá a [github.com/new](https://github.com/new) con tu cuenta.
2. En **Repository name** escribí un nombre corto, por ejemplo: `feeds-noticias`.
3. Dejá marcada la opción **Public** *(muy importante: en repositorios públicos, GitHub Actions y GitHub Pages son 100% gratis e ilimitados)*.
4. **NO** marques "Add a README file" ni ".gitignore" (dejá todo destildado).
5. Hacé clic en **Create repository**.
6. Copiá la URL que aparece en pantalla (algo como `https://github.com/TU-USUARIO/feeds-noticias.git`).

### Paso 2: Subir esta carpeta a tu repositorio
Abrí una terminal (PowerShell) dentro de `d:\laboratorio-portal\rss` y ejecutá estos comandos uno por uno (reemplazando la URL por la tuya):

```powershell
git init
git branch -M main
git config user.name "Tu Nombre"
git config user.email "tu-email-de-github@ejemplo.com"
git add .
git commit -m "Configuración inicial de Mini RSS.app"
git remote add origin https://github.com/TU-USUARIO/feeds-noticias.git
git push -u origin main
```

> La primera vez que hagas `git push`, Windows te va a abrir una ventanita de **Sign in with your browser** para iniciar sesión en tu cuenta de GitHub. Aceptá y listo.

### Paso 3: Activar GitHub Pages (una sola vez)
1. En tu repositorio de GitHub, entrá a la pestaña **Settings** (arriba a la derecha).
2. En el menú izquierdo hacé clic en **Pages**.
3. Donde dice **Build and deployment → Source**, cambiá el desplegable a **GitHub Actions**.
4. Listo (se guarda solo).

### Paso 4: Verificar la primera actualización automática
1. Entrá a la pestaña **Actions** de tu repositorio.
2. En la izquierda hacé clic en **Actualizar Feeds RSS**.
3. Si no está corriendo ya, hacé clic en **Run workflow → Run workflow**.
4. Esperá ~30 segundos hasta que aparezca el tilde verde ✅.
5. Abrí `https://<TU-USUARIO>.github.io/feeds-noticias/` en tu navegador: vas a ver la tabla con los 8 medios y un botón **Copiar URL** para cada uno.

A partir de ahí, GitHub va a correr el script **solo cada 30 minutos**, las 24 horas, todos los días, a costo \$0.

---

## Cómo actualizar tus escenarios en Make

### Opción 1: Cambio mínimo (sin tocar nada más)
En cada uno de tus 8 escenarios de Make:
1. Abrí el módulo 1 (**RSS — Watch RSS feed items**).
2. Reemplazá el campo **URL** (`https://rss.app/feeds/...`) por la URL correspondiente de tu GitHub Pages (por ejemplo `https://<TU-USUARIO>.github.io/feeds-noticias/bhinfo.xml`).
3. Guardá el escenario. Todos los mapeos (`{{1.title}}`, `{{1.url}}`, `{{1.author}}`, `{{1.description}}`, `{{1.enclosures[].url}}`) ya coinciden con tu blueprint actual.

### Opción 2 (Bonus): Ahorrar también Apify + operaciones de Make
Como nuestros feeds **ya incluyen el texto completo y limpio de cada noticia** en `{{1.description}}`, si querés:
1. Podés **borrar el módulo de Apify (`apify:webFetch`)** de tus escenarios.
2. En el módulo de OpenAI (`Reescribir artículo`), borrá la línea `Cuerpo: {{20.text}}` (o reemplazala por `{{1.description}}`), porque `{{1.description}}` ya trae la nota completa.

---

## Probar manualmente en tu PC (opcional)

```powershell
npm.cmd run generate
```

Genera todos los XML en la carpeta `public/` y actualiza el caché en `data/cache.json`.
