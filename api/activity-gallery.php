<?php
declare(strict_types=1);
require_once __DIR__ . '/drive.php';
sd_require_get();

try {
    $account = sd_account();
    if ($account === null) sd_json_response(['images' => [], 'source' => 'local']);
    $folder = sd_folder_id();
    $token = sd_token($account);
    $query = http_build_query([
        'q' => "'$folder' in parents and trashed = false and mimeType contains 'image/'",
        'orderBy' => 'modifiedTime desc',
        'pageSize' => 50,
        'fields' => 'files(id,name,mimeType)',
        'supportsAllDrives' => 'true',
        'includeItemsFromAllDrives' => 'true'
    ], '', '&', PHP_QUERY_RFC3986);
    $data = sd_drive_json(SD_DRIVE_API . '?' . $query, $token);
    $images = array_values(array_filter($data['files'] ?? [], static function ($file): bool {
        return is_array($file) && preg_match('/^[A-Za-z0-9_-]+$/D', $file['id'] ?? '') === 1 &&
            in_array($file['mimeType'] ?? '', SD_IMAGE_TYPES, true);
    }));
    sd_json_response(['images' => $images, 'source' => 'drive'], 200, 900);
} catch (Throwable $error) {
    sd_json_response(['images' => [], 'source' => 'local'], 503);
}
