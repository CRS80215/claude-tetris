# Clima actual de una ciudad, via Open-Meteo (gratis, sin API key).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File clima.ps1 ["Ciudad[, País o región]"]
# Sale con código 1 y un mensaje en stderr si no encuentra la ciudad o no hay red.
# Guardado como UTF-8 con BOM: Windows PowerShell 5.1 lee sin BOM como ANSI y rompe las tildes.
param(
    [string]$Ciudad = 'Concepción, Chile'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$inv = [Globalization.CultureInfo]::InvariantCulture
$es = [Globalization.CultureInfo]::GetCultureInfo('es-CL')

$estados = @{
    0 = 'Despejado'; 1 = 'Mayormente despejado'; 2 = 'Parcialmente nublado'; 3 = 'Nublado'
    45 = 'Niebla'; 48 = 'Niebla con escarcha'
    51 = 'Llovizna ligera'; 53 = 'Llovizna moderada'; 55 = 'Llovizna intensa'
    56 = 'Llovizna helada ligera'; 57 = 'Llovizna helada intensa'
    61 = 'Lluvia ligera'; 63 = 'Lluvia moderada'; 65 = 'Lluvia intensa'
    66 = 'Lluvia helada ligera'; 67 = 'Lluvia helada intensa'
    71 = 'Nevada ligera'; 73 = 'Nevada moderada'; 75 = 'Nevada intensa'; 77 = 'Granos de nieve'
    80 = 'Chubascos ligeros'; 81 = 'Chubascos moderados'; 82 = 'Chubascos violentos'
    85 = 'Chubascos de nieve ligeros'; 86 = 'Chubascos de nieve intensos'
    95 = 'Tormenta eléctrica'; 96 = 'Tormenta con granizo ligero'; 99 = 'Tormenta con granizo intenso'
}

# Invoke-RestMethod de PS 5.1 puede decodificar mal el UTF-8; se decodifica a mano.
function Get-OpenMeteoJson([string]$Url) {
    $resp = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri $Url
    [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray()) | ConvertFrom-Json
}

# Minúsculas y sin tildes, para comparar "Biobío" con "biobio".
function ConvertTo-Comparable([string]$Texto) {
    if (-not $Texto) { return '' }
    $sinTildes = ($Texto.Normalize([Text.NormalizationForm]::FormD).ToCharArray() |
        Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' }) -join ''
    $sinTildes.ToLowerInvariant()
}

function Write-Fallo([string]$Mensaje) {
    [Console]::Error.WriteLine($Mensaje)
    exit 1
}

$partes = $Ciudad -split ',', 2
$nombre = $partes[0].Trim()
$donde = if ($partes.Count -gt 1) { ConvertTo-Comparable $partes[1].Trim() } else { '' }
if (-not $nombre) { Write-Fallo 'Falta el nombre de la ciudad.' }

try {
    $geo = Get-OpenMeteoJson ("https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&format=json&name=" + [uri]::EscapeDataString($nombre))
} catch {
    Write-Fallo "No pude consultar Open-Meteo (geocodificación): $($_.Exception.Message)"
}

# Los resultados vienen ordenados por relevancia/población; sin país se toma el primero.
$lugar = $geo.results | Where-Object {
    -not $donde -or
    (ConvertTo-Comparable $_.country) -eq $donde -or
    (ConvertTo-Comparable $_.country_code) -eq $donde -or
    (ConvertTo-Comparable $_.admin1).Contains($donde)
} | Select-Object -First 1
if (-not $lugar) { Write-Fallo "No encontré la ciudad '$Ciudad'. Prueba con otro nombre o agrega el país (ej. 'Concepción, Chile')." }

$lat = ([double]$lugar.latitude).ToString($inv)
$lon = ([double]$lugar.longitude).ToString($inv)
try {
    $clima = Get-OpenMeteoJson "https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&timezone=auto&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m"
} catch {
    Write-Fallo "No pude consultar Open-Meteo (clima): $($_.Exception.Message)"
}

$c = $clima.current
$codigo = [int]$c.weather_code
$estado = if ($estados.ContainsKey($codigo)) { $estados[$codigo] } else { "Código WMO $codigo" }
$hora = ([datetime]::ParseExact($c.time, "yyyy-MM-dd'T'HH:mm", $inv)).ToString('yyyy-MM-dd HH:mm', $inv)
$ubicacion = (@($lugar.name, $lugar.admin1, $lugar.country) | Where-Object { $_ }) -join ', '

$ubicacion
"Dato de las $hora ($($clima.timezone); la fuente lo actualiza cada $([int]$c.interval / 60) min)"
'Estado:      ' + $estado
'Temperatura: ' + ([double]$c.temperature_2m).ToString('0.0', $es) + ' °C (sensación ' + ([double]$c.apparent_temperature).ToString('0.0', $es) + ' °C)'
'Humedad:     ' + $c.relative_humidity_2m + ' %'
'Viento:      ' + ([double]$c.wind_speed_10m).ToString('0.0', $es) + ' km/h'
