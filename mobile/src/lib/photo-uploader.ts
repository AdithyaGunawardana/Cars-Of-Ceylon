/** "Added by <name>" label, or null when the uploader is missing (older servers) or has no name. */
export function photoUploaderLabel(uploader?: { name?: string | null } | null): string | null {
  const name = uploader?.name?.trim();
  return name ? `Added by ${name}` : null;
}
