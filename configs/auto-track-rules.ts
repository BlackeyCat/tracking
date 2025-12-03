/**
 * 自动绑定埋点的默认规则配置
 */

import { TrackingType, EventType } from '../types';
import type { AutoTrackRule } from '../types/auto-track';

/**
 * 默认自动绑定规则
 */
export const DEFAULT_AUTO_TRACK_RULES: AutoTrackRule[] = [
  // 二维码图片（优先级最高，先匹配二维码）
  {
    selector: 'img',
    trackType: TrackingType.QRCODE,
    events: [EventType.EXPOSURE],
    condition: (element) => {
      const img = element as HTMLImageElement;
      return img.alt?.includes('二维码') || img.alt?.includes('【二维码】');
    },
    getResource: (element) => {
      const img = element as HTMLImageElement;
      const resource = img.src || img.getAttribute('data-src');
      if (!resource || resource.startsWith('data:')) {
        return 'base64 not upload';
      }
      return resource;
    },
    priority: 100
  },

  // 普通图片
  {
    selector: 'img',
    trackType: TrackingType.IMAGE,
    events: [EventType.EXPOSURE, EventType.CLICK, EventType.HOVER],
    condition: (element) => {
      const img = element as HTMLImageElement;
      // 排除二维码图片
      return !(img.alt?.includes('二维码') || img.alt?.includes('【二维码】'));
    },
    getResource: (element) => {
      const img = element as HTMLImageElement;
      const resource = img.src || img.getAttribute('data-src');
      if (!resource || resource.startsWith('data:')) {
        return 'base64 not upload';
      }
      return resource;
    },
    priority: 90
  },

  // 链接
  {
    selector: 'a',
    trackType: TrackingType.LINK,
    events: [EventType.EXPOSURE, EventType.CLICK],
    getResource: (element) => {
      const link = element as HTMLAnchorElement;
      return link.href;
    },
    priority: 90
  },

  // 链接预览按钮
  {
    selector: '.audit-ad-audit-tools-html-preview-btn',
    trackType: TrackingType.LINKPREVIEW,
    events: [EventType.CLICK],
    getResource: (element) => {
      const target = element as HTMLElement;
      const siblingHref = (() => {
        const parent = target.parentElement;
        if (!parent) return undefined;
        const siblingAnchor = Array.from(parent.children)
          .find(node => node !== target && node.tagName?.toLowerCase() === 'a') as HTMLAnchorElement | undefined;
        return siblingAnchor?.href;
      })();

      return siblingHref || '';
    },
    priority: 90
  },

  // 视频
  {
    selector: 'video',
    trackType: TrackingType.VIDEO,
    events: [EventType.EXPOSURE, EventType.PLAY, EventType.SPEEDCHANGE, EventType.PROGRESS, EventType.TOTALDURATION],
    getResource: (element) => {
      const video = element as HTMLVideoElement;
      return video.src || video.currentSrc;
    },
    getExtra: (element) => {
      const video = element as HTMLVideoElement;
      return {
        duration: video.duration || 0,
        videoWidth: video.videoWidth || 0,
        videoHeight: video.videoHeight || 0
      };
    },
    priority: 90
  },

  // 音频 比较特殊，业务使用的是非原生audio,audio被封装到了shadow-root无法直接获取
  {
    selector: '.audio-with-wave-container div',
    trackType: TrackingType.AUDIO,
    shadowSelector: "audio",
    events: [EventType.EXPOSURE, EventType.PLAY, EventType.SPEEDCHANGE, EventType.PROGRESS, EventType.TOTALDURATION],
    getResource: (element) => {
      const audio = element as HTMLAudioElement;
      return audio.src || audio.currentSrc;
    },
    getExtra: (element) => {
      const audio = element as HTMLAudioElement;
      return {
        duration: audio.duration || 0
      };
    },
    priority: 90
  },
  // 批注元素
  {
    selector: '.standard-annotation-list',
    trackType: TrackingType.ANNOTATION,
    events: [EventType.EXPOSURE, EventType.HOVER],
    getExtra: (element) => {
      return {
        text: element.textContent?.trim() || '',
        className: element.className
      };
    },
    priority: 90
  }
];

/**
 * 工具函数：根据优先级排序规则
 */
export function sortRulesByPriority(rules: AutoTrackRule[]): AutoTrackRule[] {
  return [...rules].sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

/**
 * 工具函数：合并默认规则和自定义规则
 */
export function mergeAutoTrackRules(customRules: AutoTrackRule[] = []): AutoTrackRule[] {
  const allRules = [...DEFAULT_AUTO_TRACK_RULES, ...customRules];
  return sortRulesByPriority(allRules);
}
