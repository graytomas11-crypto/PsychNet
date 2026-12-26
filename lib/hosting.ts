// Only set by the static export script. Next Link applies basePath automatically,
// but regular anchors and public folder assets need the prefix explicitly.
export const pagesBase = process.env.NEXT_PUBLIC_PAGES_BASE || ''
export const asset = (path: string) => pagesBase + path
