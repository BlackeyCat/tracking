/**
 * 埋点系统类型定义
 */
import type { AutoTrackOptions } from './auto-track';

// 埋点类型枚举
export enum TrackingType {
  VIDEO = 'VIDEO',
  IMAGE = 'IMAGE',
  AUDIO = 'AUDIO',
  LINK = 'LINK',
  LINKPREVIEW = 'LINKPREVIEW',
  QRCODE = 'QRCODE',           // 二维码
  ANNOTATION = 'ANNOTATION',
  HIGHLIGHT = 'HIGHLIGHT',
  SYSTEM = 'SYSTEM'            // 系统事件（如提交记录）
}

// 事件类型枚举
export enum EventType {
  EXPOSURE = 'EXPOSURE',        // 曝光
  CLICK = 'CLICK',             // 点击
  HOVER = 'HOVER',             // 悬停
  PLAY = 'PLAY',               // 播放
  SPEEDCHANGE = 'SPEEDCHANGE',  // 倍速变化
  PROGRESS = 'PROGRESS',        // 播放进度
  TOTALDURATION = 'TOTALDURATION',  // 总时长
  SUBMIT = 'SUBMIT'             // 提交事件
}

// 埋点事件数据结构
export interface TrackingEvent {
  eventId: string;              // 事件ID (自动生成的唯一标识)
  eventName: string;            // 事件名称
  pageId?: string;              // 页面ID (页面路径) - 可选，业务数据将在提交时统一添加
  queueId?: string;             // 队列ID - 可选，业务数据将在提交时统一添加
  auditTaskId?: string;         // 审核任务ID - 可选，业务数据将在提交时统一添加
  auditor?: string;             // 审核员 - 可选，业务数据将在提交时统一添加
  operationTime: number;        // 操作时间 (毫秒时间戳)
  trackingType: TrackingType;   // 埋点类型
  eventType: EventType;         // 事件类型
  resourceUrl?: string;         // 资源地址
  duration?: number;            // 时长 (毫秒)
  playbackRate?: number;        // 播放倍速
  hoverDuration?: number;       // 悬停时长 (毫秒)
  extra?: Record<string, any>;  // 其他扩展参数
}

// DOM元素埋点配置
export interface ElementTrackingConfig {
  type: TrackingType;
  events: EventType[];
  resource?: string;
  extra?: Record<string, any>;
}

// 提交类型枚举
export enum SubmitType {
  NORMAL = 'normal',           // 正常提交到接口
  NOT_SUBMIT = 'notSubmit'     // 只在控制台输出，不提交接口
}

// 全局配置
export interface TrackingConfig {
  enabled: boolean;             // 全局开关
  debug: boolean;               // 调试模式
  hoverThreshold: number;       // 悬停阈值 (毫秒)
  exposureThreshold: number;    // 曝光检测阈值 (0-1)
  autoTrack?: boolean | AutoTrackOptions;  // 自动绑定配置
  submitType?: SubmitType;      // 提交类型，默认为normal
}

// 悬停状态跟踪
export interface HoverState {
  element: Element;
  startTime: number;
  timer?: number;
}

// 播放状态跟踪
export interface PlaybackState {
  element: HTMLMediaElement;
  startTime: number;
  maxProgress: number;
  currentRate: number;
  isPlaying: boolean;
  totalDuration?: number; // 缓存的总时长（毫秒），避免重复计算和NaN问题
}

// 曝光状态跟踪
export interface ExposureState {
  element: Element;
  exposed: boolean;
  resourceUrl: string;
}

// 业务参数获取函数类型
export interface BusinessParams {
  getPageId: () => string;
  getQueueId: () => string;
  getAuditTaskId: () => string;
  getAuditor: () => string;
}

// 导出自动绑定相关类型
export * from './auto-track';
