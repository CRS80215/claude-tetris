---
name: clima
description: Use when the user asks for the current weather, temperature or conditions ("clima", "tiempo", "temperatura", "¿está lloviendo?", "weather") in Concepción, Chile or any other city, including recurring checks scheduled with /loop.
argument-hint: "[ciudad[, país o región]]"
---

# Clima actual

## Resumen

`scripts/clima.ps1` consulta Open-Meteo (gratis, sin API key) y devuelve el clima actual ya en español. Sin argumento usa **Concepción, Chile**, la ciudad del usuario.

## Uso

Ejecútalo con la ruta absoluta del directorio base de esta skill (aparece al cargarla), una vez por ciudad. El mismo comando sirve desde Bash o PowerShell:

```
powershell -NoProfile -ExecutionPolicy Bypass -File "<directorio de la skill>/scripts/clima.ps1" ["Ciudad, País"]
```

| Pedido | Argumento |
|---|---|
| "¿Qué clima hace?" | ninguno (Concepción, Chile) |
| `/clima Valdivia` | `"Valdivia"`: lo que venga como argumento de la skill |
| "clima en Concepción, Paraguay" | `"Concepción, Paraguay"` |

Lo que va después de la coma se compara con el país (`Chile`, `CL`) o la región (`Biobío`), sin importar tildes ni mayúsculas. Sin coma se toma la ciudad más relevante con ese nombre.

Salida de ejemplo:

```
Concepción, Región del Biobío, Chile
Dato de las 2026-12-16 20:45 (America/Santiago; la fuente lo actualiza cada 15 min)
Estado:      Nublado
Temperatura: 18,3 °C (sensación 17,6 °C)
Humedad:     78 %
Viento:      14,2 km/h
```

## Respuesta al usuario

En español: ubicación, hora del dato, estado, temperatura con sensación térmica, humedad y viento. Si viene de un `/loop` y el dato es el mismo que el anterior, dilo en una línea.

## Errores comunes

- **Mismos valores en consultas seguidas:** es normal. Open-Meteo publica el dato actual cada 15 minutos y el script muestra su hora. No es un fallo.
- **Nombre repetido en varios países:** Concepción existe en Chile, Paraguay, Venezuela y Filipinas. Para cualquier ciudad que no sea la del usuario, agrega el país.
- **Rehacer la consulta a mano con curl o Python:** el script ya traduce el código del clima y resuelve la ciudad; úsalo siempre. Además, Python no está instalado en este equipo (`python` abre la Microsoft Store).
- **Código de salida 1:** la ciudad no existe o no hay red. El motivo sale por stderr; muéstraselo al usuario tal cual.
