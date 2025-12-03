import type { TrackingCollector } from '../core/collector';
import  { EventType, type PlaybackState } from '../types';

/**
 * 媒体播放监听器 - 监听视频和音频的播放事件
 */
export class MediaListener {
  private collector: TrackingCollector;

  private playbackStates = new WeakMap<HTMLMediaElement, PlaybackState>();

  private activeMediaElements = new Set<HTMLMediaElement>(); // 跟踪活跃的媒体元素

  private allMediaElements = new Set<HTMLMediaElement>(); // 跟踪所有曾经播放过的媒体元素（用于最终记录）

  private finalPlaybackStates = new Map<HTMLMediaElement, PlaybackState>(); // 缓存播放状态，用于最终记录

  private recordedElements = new Set<HTMLMediaElement>(); // 记录已经上报过播放时长的元素，避免重复上报

  private eventListeners = new WeakMap<HTMLMediaElement, {
    play?: () => void;
    pause?: () => void;
    ended?: () => void;
    timeupdate?: () => void;
    loadedmetadata?: () => void;
    ratechange?: () => void;
  }>();

  constructor(collector: TrackingCollector) {
    this.collector = collector;
  }

  /**
   * 为媒体元素添加播放监听
   */
  attachTo(element: HTMLMediaElement): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    const hasPlayEvent = config.events.includes(EventType.PLAY);
    const hasSpeedChangeEvent = config.events.includes(EventType.SPEEDCHANGE);
    const hasTotalDurationEvent = config.events.includes(EventType.TOTALDURATION);

    if (!hasPlayEvent && !hasSpeedChangeEvent && !hasTotalDurationEvent) return;

    // 检查是否已经添加过监听器，避免重复绑定
    if (this.eventListeners.has(element)) {
    //   this.log('Media listener already attached to element:', element);
      return;
    }

    const handlers: any = {};

    // 添加各种媒体事件监听
    if (hasPlayEvent) {
      handlers.play = () => this.handlePlay(element);
      handlers.pause = () => this.handlePause(element);
      handlers.ended = () => this.handleEnded(element);
      handlers.timeupdate = () => this.handleTimeUpdate(element);
      handlers.loadedmetadata = () => this.handleLoadedMetadata(element);

      element.addEventListener('play', handlers.play);
      element.addEventListener('pause', handlers.pause);
      element.addEventListener('ended', handlers.ended);
      element.addEventListener('timeupdate', handlers.timeupdate);
      element.addEventListener('loadedmetadata', handlers.loadedmetadata);
    }

    if (hasSpeedChangeEvent) {
      handlers.ratechange = () => this.handleRateChange(element);
      element.addEventListener('ratechange', handlers.ratechange);
    }

    // 保存事件处理函数引用
    this.eventListeners.set(element, handlers);

    // 检查元数据是否已经加载完成，如果是，主动触发处理
    if (hasPlayEvent && element.readyState >= 1) { // HAVE_METADATA = 1
    //   this.log('Media metadata already loaded, triggering handleLoadedMetadata');
      this.handleLoadedMetadata(element);
    }

    // this.log('Media listener attached to element:', element);
  }

  /**
   * 移除媒体元素的监听
   */
  detachFrom(element: HTMLMediaElement): void {
    const handlers = this.eventListeners.get(element);
    if (!handlers) return;

    // 移除所有事件监听器
    if (handlers.play) element.removeEventListener('play', handlers.play);
    if (handlers.pause) element.removeEventListener('pause', handlers.pause);
    if (handlers.ended) element.removeEventListener('ended', handlers.ended);
    if (handlers.timeupdate) element.removeEventListener('timeupdate', handlers.timeupdate);
    if (handlers.loadedmetadata) element.removeEventListener('loadedmetadata', handlers.loadedmetadata);
    if (handlers.ratechange) element.removeEventListener('ratechange', handlers.ratechange);

    // 清理状态
    const state = this.playbackStates.get(element);
    if (state && state.isPlaying) {
      this.recordPlayDuration(element, state);
      // 标记该元素已经上报过播放时长
      this.recordedElements.add(element);
    }

    // 在删除之前，缓存状态用于最终记录
    if (state) {
      this.finalPlaybackStates.set(element, { ...state });
    }

    this.playbackStates.delete(element);
    this.activeMediaElements.delete(element);
    // 注意：不删除 allMediaElements 中的元素，因为需要在 finalizePlaying 中使用
    this.eventListeners.delete(element);

    // this.log('Media listener detached from element:', element);
  }

  /**
   * 处理播放开始
   */
  private handlePlay(element: HTMLMediaElement): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    const currentTime = element.currentTime * 1000; // 转换为毫秒
    let state = this.playbackStates.get(element);

    if (state) {
      state.isPlaying = true;
      state.currentRate = element.playbackRate;
      state.startTime = Math.min(state.startTime, currentTime);
      state.maxProgress = Math.max(state.maxProgress, currentTime);
    } else {
      // 尝试获取总时长
      const duration = element.duration;
      const totalDuration = (!isNaN(duration) && isFinite(duration) && duration > 0)
        ? duration * 1000
        : undefined;

      state = {
        element,
        startTime: currentTime,
        maxProgress: currentTime,
        currentRate: element.playbackRate,
        isPlaying: true,
        totalDuration
      };
      this.playbackStates.set(element, state);
      this.activeMediaElements.add(element); // 添加到活跃元素集合
      this.allMediaElements.add(element); // 添加到所有元素集合，用于最终记录
    }

    // 记录播放事件
    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.PLAY,
      resourceUrl: config.resource,
      playbackRate: element.playbackRate,
      extra: config.extra
    });

    // this.log('Play started:', element, `Current time: ${currentTime}ms`);
  }

  /**
   * 处理暂停
   */
  private handlePause(element: HTMLMediaElement): void {
    const state = this.playbackStates.get(element);
    if (state) {
      state.isPlaying = false;
    }
    // this.log('Play paused:', element);
  }

  /**
   * 处理播放结束
   */
  private handleEnded(element: HTMLMediaElement): void {
    const state = this.playbackStates.get(element);
    if (state) {
      this.recordPlayDuration(element, state);

      // 标记该元素已经上报过播放时长
      this.recordedElements.add(element);

      // 在删除之前，缓存状态用于最终记录
      this.finalPlaybackStates.set(element, { ...state });

      this.playbackStates.delete(element);
    }
    this.activeMediaElements.delete(element); // 从活跃元素集合移除
    // this.log('Play ended:', element);
  }

  /**
   * 处理时间更新
   */
  private handleTimeUpdate(element: HTMLMediaElement): void {
    const state = this.playbackStates.get(element);
    if (!state || !state.isPlaying) return;

    const currentTime = element.currentTime * 1000; // 转换为毫秒

    // 更新最早和最晚播放进度
    if (currentTime < state.startTime) {
      state.startTime = currentTime;
    }
    if (currentTime > state.maxProgress) {
      state.maxProgress = currentTime;
    }
  }

  /**
   * 处理元数据加载完成
   */
  private handleLoadedMetadata(element: HTMLMediaElement): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    // 记录媒体总时长
    const duration = element.duration * 1000; // 转换为毫秒

    // 缓存总时长到播放状态中（如果状态已存在的话）
    const state = this.playbackStates.get(element);
    if (state && !isNaN(duration) && isFinite(duration) && duration > 0) {
      state.totalDuration = duration;
    //   this.log('Total duration cached to state:', element, `Duration: ${duration}ms`);
    } else if (!state) {
    //   this.log('No playback state found when metadata loaded, duration will be cached when play starts');
    }

    // 只有在配置中包含 TOTALDURATION 事件时才记录
    if (config.events.includes(EventType.TOTALDURATION)) {
      this.collector.collect({
        trackingType: config.type,
        eventType: EventType.TOTALDURATION,
        resourceUrl: config.resource,
        duration: duration,
        extra: {
          ...config.extra,
          totalDuration: duration,
          eventSubType: 'metadata_loaded'
        }
      });
    }

    // this.log('Media metadata loaded:', element, `Duration: ${duration}ms`);
  }

  /**
   * 处理播放速率变化
   */
  private handleRateChange(element: HTMLMediaElement): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    const state = this.playbackStates.get(element);
    if (state) {
      state.currentRate = element.playbackRate;
    }

    // 记录倍速变化事件
    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.SPEEDCHANGE,
      resourceUrl: config.resource,
      playbackRate: element.playbackRate,
      extra: config.extra
    });

    // this.log('Playback rate changed:', element, `Rate: ${element.playbackRate}`);
  }

  /**
   * 记录播放时长
   */
  private recordPlayDuration(element: HTMLMediaElement, state: PlaybackState): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    const playDuration = state.maxProgress - state.startTime;
    // 安全获取总时长，多种策略避免 NaN
    const getTotalDuration = (): number | undefined => {
      // 策略1: 优先使用缓存的总时长
      if (state.totalDuration !== undefined) {
        return state.totalDuration;
      }

      // 策略2: 尝试从元素实时获取
      const duration = element.duration;
      if (!isNaN(duration) && isFinite(duration) && duration > 0) {
        const totalDuration = duration * 1000; // 转换为毫秒
        // 同时更新缓存，避免下次重复计算
        state.totalDuration = totalDuration;
        return totalDuration;
      }

      // 策略3: 如果元素duration不可用，尝试等待一小段时间后重试
      // 这种情况通常发生在网络较慢或元数据还在加载中
      console.warn('[MediaListener] Unable to get valid duration, element.duration is:', duration);
      return undefined;
    };

    const totalDuration = getTotalDuration();

    // 记录播放时长事件
    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.PROGRESS,
      resourceUrl: config.resource,
      duration: playDuration,
      extra: {
        ...config.extra,
        playDuration: playDuration,
        startTime: state.startTime,
        maxProgress: state.maxProgress,
        ...(totalDuration !== undefined && { totalDuration }),
        eventSubType: 'play_duration'
      }
    });

    this.log('Play duration recorded:', element, `Duration: ${playDuration}ms, Total: ${totalDuration || 'unknown'}ms`);
  }

  /**
   * 手动结束播放监控（用于页面切换等场景）
   */
  finalizePlaying(): void {
    // 遍历所有曾经播放过的媒体元素（而不仅仅是当前活跃的）
    // 这样可以确保即使元素已经结束播放或被移除，也能记录播放时长
    this.allMediaElements.forEach(element => {
      // 检查是否已经上报过，避免重复上报
      if (this.recordedElements.has(element)) {
        return; // 跳过已经上报过的元素
      }

      // 优先使用当前的播放状态，如果没有则使用缓存的状态
      let state = this.playbackStates.get(element);
      if (!state) {
        state = this.finalPlaybackStates.get(element);
      }

      if (state) {
        // 去掉 isPlaying 判断，确保在最终提交前记录所有播放时长
        // 无论视频当前是否在播放状态
        this.recordPlayDuration(element, state);
        // 标记为已上报
        this.recordedElements.add(element);
      }
    });

    // 清理所有集合
    this.activeMediaElements.clear();
    this.allMediaElements.clear();
    this.finalPlaybackStates.clear();
    this.recordedElements.clear();

    // this.log('All playing states finalized');
  }

  /**
   * 清理所有播放状态
   */
  cleanup(): void {
    this.finalizePlaying();
    // this.log('MediaListener cleaned up');
  }

  /**
   * 检查元素是否已经添加了监听器
   */
  isAttached(element: HTMLMediaElement): boolean {
    return this.eventListeners.has(element);
  }

  /**
   * 强制结束特定媒体元素的播放记录（用于元素被移除时）
   */
  finalizeElement(element: HTMLMediaElement): void {
    const state = this.playbackStates.get(element);
    if (state) {
      // 去掉 isPlaying 判断，确保在元素被移除时记录播放时长
      // 无论视频当前是否在播放状态
      this.recordPlayDuration(element, state);

      // 标记该元素已经上报过播放时长
      this.recordedElements.add(element);

      // 在删除之前，缓存状态用于最终记录
      this.finalPlaybackStates.set(element, { ...state });
    }
    this.playbackStates.delete(element);
    this.activeMediaElements.delete(element);
    // 注意：不删除 allMediaElements 中的元素，因为需要在 finalizePlaying 中使用
    // this.log('Finalized playing state for element:', element);
  }

  /**
   * 获取当前活跃媒体元素数量（调试用）
   */
  getActiveElementsCount(): number {
    return this.activeMediaElements.size;
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[MediaListener] ${message}`, ...args);
    }
  }
}
