<?php
declare(strict_types=1);
require_once __DIR__ . '/drive.php';
sd_require_get();

$id = $_GET['id'] ?? '';
if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]{10,200}$/D', $id)) {
    sd_json_response(['error' => 'Image not found.'], 404);
}

try {
    $account = sd_account();
    if ($account === null) sd_json_response(['error' => 'Image not found.'], 404);
    $token = sd_token($account);
    $query = http_build_query([
        'fields' => 'id,mimeType,parents,trashed,size,thumbnailLink',
        'supportsAllDrives' => 'true'
    ], '', '&', PHP_QUERY_RFC3986);
    $file = sd_drive_json(SD_DRIVE_API . '/' . rawurlencode($id) . '?' . $query, $token);
    if (!empty($file['trashed']) || !in_array(sd_folder_id(), $file['parents'] ?? [], true) ||
        !in_array($file['mimeType'] ?? '', SD_IMAGE_TYPES, true)) {
        sd_json_response(['error' => 'Image not found.'], 404);
    }

    // Drive thumbnail links are short-lived and require a server-side request.
    $bytes = null;
    $thumbnail = $file['thumbnailLink'] ?? '';
    $parts = is_string($thumbnail) ? parse_url($thumbnail) : false;
    $host = strtolower($parts['host'] ?? '');
    if (($parts['scheme'] ?? '') === 'https' && str_ends_with($host, '.googleusercontent.com') &&
        !isset($parts['user']) && !isset($parts['port'])) {
        try {
            $bytes = sd_request($thumbnail, ['Authorization: Bearer ' . $token], null, 4194304);
        } catch (Throwable $error) {
            $bytes = null;
        }
    }
    if ($bytes === null) {
        if ((int) ($file['size'] ?? 0) > 8388608) sd_json_response(['error' => 'Image too large.'], 413);
        $bytes = sd_request(SD_DRIVE_API . '/' . rawurlencode($id) . '?alt=media&supportsAllDrives=true',
            ['Authorization: Bearer ' . $token], null, 8388608);
    }
    $info = @getimagesizefromstring($bytes);
    $type = $info['mime'] ?? '';
    if (!in_array($type, SD_IMAGE_TYPES, true)) sd_json_response(['error' => 'Invalid image.'], 415);
    header('Content-Type: ' . $type);
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: public, max-age=900');
    echo $bytes;
} catch (Throwable $error) {
    sd_json_response(['error' => 'Image unavailable.'], 503);
}
