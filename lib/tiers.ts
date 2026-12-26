export const tiers: Record<string, { title: string; color: string }> = {
  regulated: { title: 'State-regulated access', color: '#276955' },
  enacted: { title: 'Program enacted', color: '#559b87' },
  municipal: { title: 'Municipal decriminalization', color: '#7274a6' },
  legislation: { title: 'Active legislation', color: '#d79b42' },
  prohibited: { title: 'Schedule I / prohibited', color: '#a85d4d' },
  unknown: { title: 'State law unreviewed', color: '#dde4e0' },
}
