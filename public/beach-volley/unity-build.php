<?php
declare(strict_types=1);

$method = $_SERVER['REQUEST_METHOD'];
if ($method !== 'GET' && $method !== 'HEAD') {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit;
}

$path = rawurldecode($_SERVER['PATH_INFO'] ?? '');
$build = json_decode(@file_get_contents(__DIR__ . '/unity-build.json') ?: '{}', true);
if (!preg_match('#\A/([a-f0-9]{20})/([A-Za-z0-9._ /-]+)\z#D', $path, $parts)
    || preg_match('#(?:\A|/)\.{1,2}(?:/|\z)#', $parts[2])
    || $parts[1] !== ($build['revision'] ?? '')
    || !in_array($parts[2], $build['files'] ?? [], true)) {
    header('Cache-Control: no-store');
    http_response_code(404);
    exit;
}

$file = __DIR__ . '/_unity/' . $parts[1] . '/' . $parts[2];
$bytes = @filesize($file);
if ($bytes === false) {
    header('Cache-Control: no-store');
    http_response_code(404);
    exit;
}

// Keep the build's existing compression so the browser can stream the WASM compiler.
ini_set('zlib.output_compression', '0');
if (function_exists('apache_setenv')) apache_setenv('no-gzip', '1');
$encoding = preg_match('/\.gz$/D', $file) ? 'gzip' : null;
$name = preg_replace('/\.gz$/D', '', $file);
$type = $encoding ? 'application/gzip' : 'application/octet-stream';
if (preg_match('/\.wasm$/D', $name)) $type = 'application/wasm';
if (preg_match('/\.js$/D', $name)) $type = 'application/javascript';
header('Content-Type: ' . $type);
if ($encoding) header('Content-Encoding: ' . $encoding);
header('Content-Length: ' . $bytes);
header('Cache-Control: public, max-age=31536000, immutable, no-transform');
header('X-Content-Type-Options: nosniff');
if ($method === 'GET') readfile($file);
