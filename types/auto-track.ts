/**
 * 自动绑定埋点配置类型定义
 */

import type { TrackingType, EventType } from './index';

/**
 * 自动绑定规则配置
 */
export interface AutoTrackRule {
  /** 元素选择器 */
  selector: string;
  /** 对应的埋点类型 */
  trackType: TrackingType;
  /** 监听的事件类型列表 */
  events: EventType[];
  /** 资源地址获取函数 */
  getResource?: (element: Element) => string | null;
  /** 额外数据获取函数 */
  getExtra?: (element: Element) => Record<string, any> | undefined;
  /** 元素匹配的额外条件 */
  condition?: (element: Element) => boolean;
  /** 规则优先级，数字越大优先级越高 */
  priority?: number;
  /** 绑定到shadow内部的选择器 */
  shadowSelector?: string;
}

/**
 * 自动绑定配置选项
 */
export interface AutoTrackOptions {
  /** 扫描的根容器选择器，默认为 'body' */
  scope?: string;
  /** 自定义规则列表，会与默认规则合并 */
  customRules?: AutoTrackRule[];
  /** 是否启用防抖，默认为 true */
  enableDebounce?: boolean;
  /** 防抖延迟时间，默认 100ms */
  debounceDelay?: number;
  /** 是否跳过已有埋点配置的元素，默认为 true */
  skipExisting?: boolean;
  /** DOM变化处理延迟时间，默认 10ms */
  processingDelay?: number;
  /** 是否启用批量处理模式，默认为 true */
  enableBatchProcessing?: boolean;
}

/**
 * 扫描结果统计
 */
export interface AutoTrackResult {
  /** 扫描的元素总数 */
  totalScanned: number;
  /** 匹配规则的元素数 */
  matched: number;
  /** 跳过的已配置元素数 */
  skipped: number;
  /** 实际绑定的元素数 */
  bound: number;
  /** 各类型的绑定统计 */
  typeStats: Record<TrackingType, number>;
}
