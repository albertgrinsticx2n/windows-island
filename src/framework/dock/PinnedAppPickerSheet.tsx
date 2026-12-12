import React, { useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Check,
  Pin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { desktopBridge } from '../bridge/desktopBridge';
import type { InstalledAppInfo, IslandPluginContext } from '../types';
import { useDesktopSystem } from '../../plugins/desktop-hub';
import { pinnedAppsStore, usePinnedDockApps } from './pinnedAppsStore';

function hashHue(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i++) {
    h = (h * 31 + label.charCodeAt(i)) % 360;
  }
  return h;
}

export const AppIconTile: React.FC<{
  name: string;
  iconDataUrl?: string;
  size?: number;
}> = ({ name, iconDataUrl, size = 26 }) => {
  const hue = hashHue(name || 'app');
  if (iconDataUrl) {
    return (
      <img
        src={iconDataUrl}
        alt=""
        draggable={false}
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          objectFit: 'contain',
          flexShrink: 0,
          pointerEvents: 'none',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35))',
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: `linear-gradient(135deg, hsla(${hue}, 78%, 56%, 0.42), hsla(${(hue + 32) % 360}, 74%, 44%, 0.24))`,
        border: `1px solid hsla(${hue}, 82%, 68%, 0.45)`,
        color: '#ffffff',
        fontSize: Math.max(10, Math.round(size * 0.44)),
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {(name || 'A').slice(0, 1).toUpperCase()}
    </div>
  );
};

export const PinnedAppPickerSheet: React.FC<{
  pluginCtx: IslandPluginContext;
  onClose: () => void;
}> = ({ pluginCtx }) => {
  const pinned = usePinnedDockApps();
  const { windows } = useDesktopSystem();
  const [query, setQuery] = useState('');
  const [installed, setInstalled] = useState<InstalledAppInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const list = await desktopBridge.listInstalledApps(query, 64);
        if (alive) setInstalled(Array.isArray(list) ? list : []);
      } finally {
        if (alive) setLoading(false);
      }
    }, query ? 120 : 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  // Merge running windows + system tools + installed apps into one clean searchable list
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: {
      key: string;
      name: string;
      path: string;
      appId?: string;
      subtitle: string;
      processHint?: string;
      iconPath?: string;
      iconDataUrl?: string;
      badge?: string;
    }[] = [];
    const seen = new Set<string>();

    const pushUnique = (entry: (typeof out)[number]) => {
      const k = entry.name.trim().toLowerCase();
      if (!k || seen.has(k)) return;
      if (q && !k.includes(q) && !entry.path.toLowerCase().includes(q) && !entry.subtitle.toLowerCase().includes(q)) {
        return;
      }
      seen.add(k);
      out.push(entry);
    };

    // 1. Currently running desktop windows (have live icons & exe paths!)
    for (const w of windows) {
      if (!w.exePath) continue;
      pushUnique({
        key: `win_${w.id}`,
        name: w.displayName || w.processName,
        path: w.exePath,
        subtitle: '正在运行',
        processHint: w.processName,
        iconPath: w.exePath,
        iconDataUrl: w.iconDataUrl,
        badge: '运行中',
      });
    }

    // 2. Installed Windows apps (Desktop + Start Menu + UWP)
    for (const app of installed) {
      pushUnique({
        key: app.id,
        name: app.name,
        path: app.path,
        appId: app.appId,
        subtitle: app.subtitle || '已安装应用',
        iconPath: app.iconPath,
        iconDataUrl: app.iconDataUrl,
      });
    }

    // 3. System quick tools
    for (const sys of pinnedAppsStore.getSystemQuickApps()) {
      pushUnique({
        key: sys.id,
        name: sys.name,
        path: sys.path,
        subtitle: sys.subtitle,
        iconPath: sys.iconPath,
        iconDataUrl: sys.iconDataUrl,
        badge: '系统',
      });
    }

    return out;
  }, [windows, installed, query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Current Pinned Bar Strip */}
      <div className="glass-subcard" style={{ padding: '10px 11px', borderRadius: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
            fontSize: 11.5,
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Pin size={12} color="#38bdf8" />
            已固定到顶部灵动岛 ({pinned.length}/10)
          </span>
          <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>支持左/右调序与点击移除</span>
        </div>

        {pinned.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '6px 2px' }}>
            尚未固定快捷方式，从下方列表中点击“固定”即可添加到顶部岛。
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {pinned.map((app, idx) => (
              <div
                key={app.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 6px 4px 6px',
                  borderRadius: 11,
                  background: 'var(--glass-card-bg)',
                  border: '1px solid var(--glass-card-border)',
                  maxWidth: 185,
                }}
              >
                <AppIconTile name={app.name} iconDataUrl={app.iconDataUrl} size={20} />
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 88,
                  }}
                >
                  {app.name}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <button
                    type="button"
                    className="glass-icon-btn"
                    style={{ width: 18, height: 18, opacity: idx === 0 ? 0.35 : 0.85 }}
                    disabled={idx === 0}
                    title="左移"
                    onClick={() => void pinnedAppsStore.moveApp(app.id, -1)}
                  >
                    <ArrowLeft size={10} />
                  </button>
                  <button
                    type="button"
                    className="glass-icon-btn"
                    style={{ width: 18, height: 18, opacity: idx === pinned.length - 1 ? 0.35 : 0.85 }}
                    disabled={idx === pinned.length - 1}
                    title="右移"
                    onClick={() => void pinnedAppsStore.moveApp(app.id, 1)}
                  >
                    <ArrowRight size={10} />
                  </button>
                  <button
                    type="button"
                    className="glass-icon-btn"
                    style={{ width: 18, height: 18, color: '#f87171' }}
                    title="取消固定"
                    onClick={() => void pinnedAppsStore.unpinApp(app.id)}
                  >
                    <X size={10} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Search Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '7px 11px',
          borderRadius: 12,
          background: 'var(--input-bg)',
          border: '1px solid var(--input-border)',
        }}
      >
        <Search size={14} color="var(--text-muted)" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索已安装软件、桌面快捷方式或运行中应用..."
          autoFocus
          style={{
            flex: 1,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: 'var(--text-primary)',
            fontSize: 12.5,
            fontFamily: 'inherit',
          }}
        />
        {query && (
          <button
            type="button"
            className="glass-icon-btn"
            style={{ width: 20, height: 20 }}
            onClick={() => setQuery('')}
          >
            <X size={11} />
          </button>
        )}
      </div>

      {/* Available Apps Visual Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
        {loading && candidates.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 18, fontSize: 12, color: 'var(--text-muted)' }}>
            正在扫描本机已安装软件...
          </div>
        ) : candidates.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 18, fontSize: 12, color: 'var(--text-muted)' }}>
            未找到匹配软件，也可以直接在「聚合搜索」中右键任意应用固定到顶部岛。
          </div>
        ) : (
          candidates.slice(0, 36).map((item) => {
            const already = pinnedAppsStore.isPinned({
              path: item.path,
              appId: item.appId,
              name: item.name,
            });
            return (
              <div
                key={item.key}
                className="glass-subcard"
                style={{
                  padding: '8px 9px',
                  borderRadius: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                  <AppIconTile name={item.name} iconDataUrl={item.iconDataUrl} size={26} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.name}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: item.badge === '运行中' ? '#34d399' : 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.badge ? `${item.badge} · ${item.subtitle}` : item.subtitle}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`glass-pill-btn ${already ? 'glass-pill-btn-primary' : ''}`}
                  style={{ height: 24, padding: '0 8px', fontSize: 11, flexShrink: 0 }}
                  onClick={async () => {
                    if (already) {
                      await pinnedAppsStore.unpinByTarget({
                        path: item.path,
                        appId: item.appId,
                        name: item.name,
                      });
                    } else {
                      const res = await pinnedAppsStore.pinApp({
                        name: item.name,
                        path: item.path,
                        appId: item.appId,
                        processHint: item.processHint,
                        iconPath: item.iconPath,
                        iconDataUrl: item.iconDataUrl,
                      });
                      if (!res.ok && res.reason === 'limit-reached') {
                        pluginCtx.pushToast({
                          title: '顶部岛最多固定 10 个软件',
                          subtitle: '请先移除一个旧快捷方式再添加',
                          accentColor: '#f59e0b',
                        });
                      }
                    }
                  }}
                >
                  {already ? <Check size={11} /> : <Plus size={11} />}
                  <span>{already ? '已固定' : '固定'}</span>
                </button>
              </div>
            );
          })
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--text-muted)' }}>
        <Sparkles size={11} />
        <span>提示：右键顶部岛任意图标可快速调整顺序或取消固定；左键点击直接启动或聚焦窗口。</span>
      </div>
    </div>
  );
};

export const AppWindowBadgeIcon = AppWindow;
