/**
 * 业务参数工具函数
 */

/**
 * 获取页面ID（路径）
 */
export function getPageId(): string {
  return window.location.pathname;
}

/**
 * 获取队列ID（占位函数，后续替换）
 */
export function getQueueId(): string {
  // TODO: 替换为实际的队列ID获取逻辑
  return 'default-queue-id';
}

/**
 * 获取审核任务ID（占位函数，后续替换）
 */
export function getAuditTaskId(): string {
  // TODO: 替换为实际的审核任务ID获取逻辑
  // 可能从URL参数、全局变量或API获取
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('taskId') || 'default-audit-task-id';
}

/**
 * 获取审核员（占位函数，后续替换）
 */
export function getAuditor(): string {
  // TODO: 替换为实际的审核员获取逻辑
  // 可能从用户信息、token或API获取
  return 'default-auditor';
}

/**
 * 生成唯一ID
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 安全的JSON解析
 */
export function safeJSONParse<T = any>(str: string, defaultValue: T = null as T): T {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue;
  }
}

/**
 * 防抖函数
 */
export function debounce<T extends (...args: any[]) => void>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: number | null = null;
  
  return (...args: Parameters<T>) => {
    if (timeout) {
      clearTimeout(timeout);
    }
    
    timeout = window.setTimeout(() => {
      func(...args);
    }, wait);
  };
}

/**
 * 节流函数
 */
export function throttle<T extends (...args: any[]) => void>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, wait);
    }
  };
}

/**
 * 检查元素是否在视口中
 */
export function isElementInViewport(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

/**
 * 检查是否为媒体元素
 */
export function isMediaElement(el: Element): el is HTMLMediaElement {
  return el instanceof HTMLVideoElement || el instanceof HTMLAudioElement;
}

/**
 * 格式化时长（毫秒转可读格式）
 */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  
  if (hours > 0) {
    return `${hours}:${(minutes % 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  } else if (minutes > 0) {
    return `${minutes}:${(seconds % 60).toString().padStart(2, '0')}`;
  } else {
    return `${seconds}s`;
  }
}

/**
 * 调试工具
 */
export const DebugUtils = {
  /**
   * 启用调试模式
   */
  enableDebug(): void {
    localStorage.setItem('tracking-debug', 'true');
    console.log('[DebugUtils] Debug mode enabled');
  },
  
  /**
   * 禁用调试模式
   */
  disableDebug(): void {
    localStorage.setItem('tracking-debug', 'false');
    console.log('[DebugUtils] Debug mode disabled');
  },
  
  /**
   * 检查是否处于调试模式
   */
  isDebugMode(): boolean {
    return localStorage.getItem('tracking-debug') === 'true';
  },
  
  /**
   * 打印埋点元素信息
   */
  logTrackingElements(): void {
    const elements = document.querySelectorAll('[data-track-type]');
    console.group('[DebugUtils] Tracking Elements');
    elements.forEach((el, index) => {
      console.log(`Element ${index + 1}:`, {
        element: el,
        type: el.getAttribute('data-track-type'),
        events: el.getAttribute('data-track-events'),
        resource: el.getAttribute('data-track-resource'),
        extra: el.getAttribute('data-track-extra')
      });
    });
    console.groupEnd();
  }
};
