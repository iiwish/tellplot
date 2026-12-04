export const SITE_ORIGIN = 'https://tellplot.com';

export interface SiteMetadata {
  readonly path: '/' | '/examples' | '/docs' | '/playground' | '/privacy';
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl: string;
}

export const SITE_METADATA = {
  home: {
    path: '/',
    title: 'TellPlot | 可编辑基础图表',
    description: 'TellPlot 是基于 AntV G2 的轻量、可嵌入、可编辑基础图表库。',
    canonicalUrl: `${SITE_ORIGIN}/`,
  },
  examples: {
    path: '/examples',
    title: '图表示例 | TellPlot',
    description: '浏览 TellPlot 已验证的瀑布图、分类图和 2 至 4 序列业务比较示例。',
    canonicalUrl: `${SITE_ORIGIN}/examples`,
  },
  docs: {
    path: '/docs',
    title: '开发者文档 | TellPlot',
    description: '了解 tellplot 2.0 的安装、schema 3.0 多序列数据合同、安全配置和导出能力。',
    canonicalUrl: `${SITE_ORIGIN}/docs`,
  },
  playground: {
    path: '/playground',
    title: '在线编辑 | TellPlot',
    description: '实时编辑 TellPlot 公共图表配置与视图状态，并同步查看结构和图形变化。',
    canonicalUrl: `${SITE_ORIGIN}/playground`,
  },
  privacy: {
    path: '/privacy',
    title: '隐私说明 | TellPlot',
    description:
      'TellPlot 在线工具收集哪些匿名使用统计、不收集什么、保存多久，以及如何关闭统计与重置匿名标识。',
    canonicalUrl: `${SITE_ORIGIN}/privacy`,
  },
} as const satisfies Record<string, SiteMetadata>;

export type IndexableSitePage = keyof typeof SITE_METADATA;

export function siteMetadataForPage(page: IndexableSitePage): SiteMetadata {
  return SITE_METADATA[page];
}
