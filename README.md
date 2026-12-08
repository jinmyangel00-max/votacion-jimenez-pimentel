# Sistema de Votación Escolar · I.E. Jiménez Pimentel

Sistema completo para la elección de **Alcalde Escolar**: votación secreta para ~1400 estudiantes con 3 listas, padrón importable desde Excel, panel de administrador con seguimiento en vivo y resultados oficiales descargables.

## Pantallas

| Ruta | Descripción |
|---|---|
| `/` | Pantalla de votación del estudiante (ideal para computador/mesa de votación). |
| `/admin` | Panel del comité electoral (requiere contraseña). |
| `/resultados` | Pantalla pública de resultados: antes del cierre muestra "votación abierta"; al cerrar, publica el ganador. |

## Acceso rápido

- **Contraseña inicial del panel:** `jimenez2026` (cámbiala en *Configuración → Seguridad*).
- Actualmente el sistema tiene **datos de demostración** cargados (1400 estudiantes ficticios y votos simulados) para que puedas explorar el panel de inmediato. **Para el día de la elección real**, sigue la sección *"Preparar la elección real"*.

## Qué necesita

- Node.js 18 o superior.
- Un solo computador encendido en el colegio haciendo de servidor; los demás equipos se conectan por la red local (o por internet si se publica). Sin bases de datos externas: todo se guarda en `data/election.json`.

## Instalación y arranque

```bash
npm install     # solo la primera vez
npm run build   # compila la interfaz (solo la primera vez o tras cambios)
npm start       # servidor en http://localhost:4000
```

Para desarrollo (con recarga automática):

```bash
npm run dev     # servidor API en :4000 + interfaz en http://localhost:5173
```

## Preparar la elección real (paso a paso)

1. **Limpia los datos de demostración.** Con el servidor detenido, borra el archivo `data/election.json` y vuelve a iniciarlo. (Alternativa: desde *Configuración → Zona de riesgo* usa "Reiniciar votación" y luego "Eliminar padrón completo", pero borrar el archivo es más limpio.)
2. Entra a `/admin` con la contraseña inicial y **cámbiala** en *Configuración → Seguridad*.
3. En *Configuración*, sube el **logo de la institución** (PNG/JPG/SVG) y verifica los nombres de institución y elección.
4. En *Estudiantes → Importar Excel*, sube el padrón. Columnas aceptadas (la primera fila debe ser el encabezado):

   | Dato | Encabezados aceptados (ejemplos) |
   |---|---|
   | Documento del estudiante | `DOCUMENTO`, `DNI`, `Cédula`, `Código`, `ID`… |
   | Nombre | `NOMBRE COMPLETO`, `NOMBRES`, `Estudiante`… (+ columna `APELLIDOS` opcional) |
   | Grado | `GRADO`, `AÑO`… |
   | Sección | `SECCION`, `Salón`, `Grupo`… |
   | PIN (opcional) | `PIN`, `Clave`… Si un estudiante tiene PIN, se le pedirá además del documento. |

   Hay una plantilla de ejemplo descargable dentro del importador y en `/api/admin/students/template` (requiere sesión).

   ✅ Verificado con el padrón del colegio (`dni,nombre,grado,seccion` con grados en palabras PRIMERO…SEXTO): las tildes con doble codificación se reparan automáticamente, los grados se convierten a número (PRIMERO→1 … SEXTO→6) y las columnas extra (`ha_votado`, `creado_en`) se ignoran — todos ingresan pendientes de votar. También puedes cargarlo por línea de comandos: `node scripts/load-padron.js <archivo> --force`.
5. En *Listas*, escribe el nombre, lema, color y candidatos (alcalde, vicealcalde, etc.) de las 3 listas.
6. En el *Panel*, pulsa **Abrir votación**. Desde ese momento cada estudiante vota en `/` identificándose con su documento (y PIN si lo tiene).
7. Sigue el avance en vivo en el panel (se actualiza solo, sin recargar).
8. Al terminar, pulsa **Cerrar votación**. Los resultados se publican automáticamente en `/resultados` y el panel habilita el **acta oficial imprimible** y las descargas en Excel/CSV.

## El panel en vivo muestra

- Estudiantes habilitados, votos emitidos, cuántos faltan y % de participación.
- Intención de voto por lista, quién lidera y gráfico de avance en el tiempo.
- Participación por grado y últimos votos registrados.
- Padrón completo con buscador, filtros (votaron/pendientes), edición, reinicio de voto individual (con confirmación) y exportación a Excel.
- Resultados con gráfico de barras, tabla de conteo y acta oficial lista para imprimir/guardar en PDF.

## Seguridad y garantías

- **Un voto por estudiante:** el sistema bloquea documentos repetidos.
- **Voto secreto:** el vínculo estudiante↔voto no se muestra en ninguna pantalla ni exportación; solo se exporta si votó y su comprobante (`JP-XXXX-XXXX`).
- **PIN opcional por estudiante** (desde el Excel o editando su ficha).
- Contraseña del panel con hash seguro, sesión con expiración, límite de intentos y cookies `HttpOnly`.
- Pantallas de votación con **auto-reinicio**: si nadie toca el equipo por 3 minutos (o tras votar, a los 20 s), vuelve al inicio para proteger la privacidad del siguiente estudiante.
- Reabrir una votación cerrada exige escribir `REABRIR`; reiniciar exige `REINICIAR`. Nada se borra con un clic accidental.

## Respaldo

Todo el estado vive en un único archivo: `data/election.json`. Para respaldar la elección, copia ese archivo (con el servidor detenido o también sirve en caliente: se guarda de forma atómica en cada cambio). Para restaurar, reemplázalo y reinicia.

## Problemas frecuentes

- **"La votación no está abierta":** ábrela desde el panel (botón *Abrir votación*). Requiere padrón cargado y listas con nombre.
- **"Este documento ya registró su voto":** el estudiante ya votó. Si fue un error de mesa, el administrador puede reiniciar su voto desde *Estudiantes*.
- **No se pudo conectar (pantalla de error):** el servidor no está corriendo. Inícialo con `npm start`.
- **Puerto ocupado:** arranca con otro puerto: `PORT=4001 npm start` y usa `http://localhost:4001`.
- **Red local del colegio:** ejecuta el servidor en un PC, luego comparte `http://<IP-del-PC-en-la-red>:4000`. En Windows: `ipconfig` muestra la IP. Asegura tener el firewall permitiendo el puerto 4000 en la red privada.

## Despliegue en la nube: GitHub + Vercel + Supabase (recomendado)

El sistema funciona en dos modos:
- **Sin variables `SUPABASE_*`** → guarda todo en `data/election.json` (ideal para el computador del colegio).
- **Con `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`** → PostgreSQL en Supabase (persiste en Vercel; recomendado).

### 1. Crear la base de datos en Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) (plan gratuito alcanza).
2. En **SQL Editor**, pega y ejecuta el contenido de `supabase/schema.sql` (crea `settings`, `lists`, `students`, `votes` con RLS cerrado al público; la app entra con la `service_role key`).
3. En **Project Settings → API** anota la **Project URL** y la **service_role key** (¡secreta! jamás en el frontend ni en GitHub).

### 2. Migrar el padrón actual a Supabase
```bash
SUPABASE_URL=https://TU-PROYECTO.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=eyJ... \
npm run db:migrate
```
Esto sube institución, listas, padrón (1120 estudiantes) y votos de `data/election.json`. La integridad “un voto por estudiante” queda garantizada además por una **restricción UNIQUE** en BD.

### 3. Subir a GitHub
```bash
git init && git add . && git commit -m "Sistema de votación escolar Jiménez Pimentel"
git branch -M main && git remote add origin <URL-DE-TU-REPO> && git push -u origin main
```
(`data/`, `dist/`, `node_modules/` y `.env` ya están en `.gitignore`: el padrón real y las claves nunca se suben.)

### 4. Desplegar en Vercel
1. Importa el repo en [vercel.com](https://vercel.com); `vercel.json` ya define build (`dist`) y función serverless `api/index.js`.
2. En **Settings → Environment Variables** agrega: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `ADMIN_SESSION_SECRET` (cadena larga aleatoria).
3. Deploy. La primera visita creará la configuración inicial si la BD está vacía.

Notas de nube: en Vercel no hay SSE (el panel se actualiza por polling cada 4 s), las sesiones son tokens firmados sin estado, y el límite de subida por función es ~4.5 MB (el padrón CSV pesa ~100 KB). El límite de intentos de login es por instancia; para endurecerlo, muévelo a una tabla/KV si el panel se expone a internet.

## Estructura

```
server/      API Express: votación, admin, Excel, estadísticas y eventos en vivo (SSE)
  app.js     aplicación reutilizable (local y Vercel vía api/index.js)
  store.js   almacén dual: JSON local o Supabase (con caché + sincronización)
  supabase.js cliente, carga completa y escritura por diferencias
api/         entry point serverless para Vercel
supabase/    schema.sql para crear las tablas en PostgreSQL
src/pages/   VoterPage (/) · PublicResultsPage (/resultados) · admin/ (panel completo)
data/        election.json (solo modo local; en la nube se usa Supabase)
scripts/     seed-demo.js (datos demo) · load-padron.js (CSV→BD) · migrate-to-supabase.js (JSON→Supabase)
```

## Notas técnicas

- React 18 + Vite + React Router; gráficos con Recharts; Excel con SheetJS (xlsx).
- El panel administrativo se carga como chunk separado (~190 KB gzip): la pantalla del estudiante es ligera para computadores sencillos.
- Sin dependencias de base de datos ni servicios externos: funciona sin internet una vez instalado.
