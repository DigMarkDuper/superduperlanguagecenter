<?php
declare(strict_types=1);

// Shared server-side helpers. Credentials must live outside the document root.
const SD_DRIVE_FOLDER = '107X5NlsePkfL4cUEcxMcubN7vGQ6weSi';
const SD_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const SD_DRIVE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SD_DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const SD_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function sd_folder_id(): string {
    $id = getenv('SUPERDUPER_DRIVE_FOLDER_ID') ?: SD_DRIVE_FOLDER;
    if (!preg_match('/^[A-Za-z0-9_-]+$/D', $id)) throw new RuntimeException('Invalid folder.');
    return $id;
}

function sd_account(): ?array {
    $root = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($root === false || $root === DIRECTORY_SEPARATOR) return null;
    $path = getenv('SUPERDUPER_DRIVE_CONFIG') ?: dirname($root) . '/superduper-private/drive-service-account.json';
    $resolved = realpath($path);
    if ($resolved === false || !is_file($resolved) || !is_readable($resolved)) return null;
    $rootPrefix = rtrim($root, '/\\') . DIRECTORY_SEPARATOR;
    $comparePath = PHP_OS_FAMILY === 'Windows' ? strtolower($resolved) : $resolved;
    $compareRoot = PHP_OS_FAMILY === 'Windows' ? strtolower($rootPrefix) : $rootPrefix;
    if (str_starts_with($comparePath, $compareRoot)) return null;
    if (filesize($resolved) > 65536) return null;
    $account = json_decode((string) file_get_contents($resolved), true);
    if (!is_array($account) || ($account['type'] ?? '') !== 'service_account' ||
        empty($account['client_email']) || empty($account['private_key'])) return null;
    $account['_private_dir'] = dirname($resolved);
    return $account;
}

function sd_base64url(string $value): string {
    return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
}

function sd_request(string $url, array $headers = [], ?string $post = null, int $limit = 1048576): string {
    if (!function_exists('curl_init')) throw new RuntimeException('cURL unavailable.');
    $body = '';
    $curl = curl_init($url);
    if ($curl === false) throw new RuntimeException('Request unavailable.');
    curl_setopt_array($curl, [
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$body, $limit): int {
            if (strlen($body) + strlen($chunk) > $limit) return 0;
            $body .= $chunk;
            return strlen($chunk);
        }
    ]);
    if ($post !== null) {
        curl_setopt($curl, CURLOPT_POST, true);
        curl_setopt($curl, CURLOPT_POSTFIELDS, $post);
    }
    $ok = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);
    if ($ok === false || $status < 200 || $status >= 300) throw new RuntimeException('Drive request failed.');
    return $body;
}

function sd_new_token(array $account): array {
    if (!function_exists('openssl_sign')) throw new RuntimeException('OpenSSL unavailable.');
    $now = time();
    $header = sd_base64url(json_encode(['alg' => 'RS256', 'typ' => 'JWT'], JSON_THROW_ON_ERROR));
    $claims = sd_base64url(json_encode([
        'iss' => $account['client_email'], 'scope' => SD_DRIVE_SCOPE, 'aud' => SD_DRIVE_TOKEN_URL,
        'iat' => $now, 'exp' => $now + 3600
    ], JSON_THROW_ON_ERROR));
    $unsigned = $header . '.' . $claims;
    if (!openssl_sign($unsigned, $signature, $account['private_key'], OPENSSL_ALGO_SHA256)) {
        throw new RuntimeException('Signing failed.');
    }
    $payload = http_build_query([
        'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        'assertion' => $unsigned . '.' . sd_base64url($signature)
    ], '', '&', PHP_QUERY_RFC3986);
    $token = json_decode(sd_request(SD_DRIVE_TOKEN_URL, ['Content-Type: application/x-www-form-urlencoded'], $payload), true);
    if (!is_string($token['access_token'] ?? null)) throw new RuntimeException('Token unavailable.');
    return ['token' => $token['access_token'], 'expires' => $now + (int) ($token['expires_in'] ?? 3600)];
}

function sd_token(array $account): string {
    // Optional private cache. If the directory is read-only, request a token directly.
    $cache = $account['_private_dir'] . '/.drive-token-' . hash('sha256', $account['client_email'] . $account['private_key']) . '.json';
    $oldMask = umask(0077);
    $handle = @fopen($cache, 'c+');
    umask($oldMask);
    if ($handle === false) return sd_new_token($account)['token'];
    @chmod($cache, 0600);
    try {
        if (!flock($handle, LOCK_EX)) return sd_new_token($account)['token'];
        rewind($handle);
        $saved = json_decode((string) stream_get_contents($handle), true);
        if (is_string($saved['token'] ?? null) && (int) ($saved['expires'] ?? 0) > time() + 60) {
            return $saved['token'];
        }
        $token = sd_new_token($account);
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, json_encode($token, JSON_THROW_ON_ERROR));
        fflush($handle);
        return $token['token'];
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

function sd_drive_json(string $url, string $token): array {
    $data = json_decode(sd_request($url, ['Authorization: Bearer ' . $token]), true);
    if (!is_array($data)) throw new RuntimeException('Invalid Drive response.');
    return $data;
}

function sd_json_response(array $data, int $status = 200, int $ttl = 0): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header($ttl > 0 ? 'Cache-Control: public, max-age=' . $ttl : 'Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function sd_require_get(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
        header('Allow: GET');
        sd_json_response(['error' => 'Method not allowed.'], 405);
    }
}
