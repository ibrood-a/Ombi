import { CommonModule } from "@angular/common";
import { Component, OnDestroy, OnInit } from "@angular/core";
import { CustomMediaService, IDownloadProgress } from "./custom-media.service";

@Component({
  standalone: true,
  selector: "app-downloads",
  imports: [CommonModule],
  template: `
    <div class="ombi-page">
      <div class="ombi-page-header">
        <div>
          <h2 class="ombi-page-title">Downloading Now ({{ downloads.length }})</h2>
          <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">
            Live Radarr, Sonarr &amp; qBittorrent queue • auto-refreshes every 5s
          </div>
        </div>
        <button class="ombi-btn" (click)="refresh()">
          <i class="fas fa-sync-alt"></i> Refresh
        </button>
      </div>

      <div *ngIf="!downloads.length" class="ombi-panel" style="color:var(--ombi-text-muted);text-align:center;padding:36px">
        <i class="fas fa-check-circle" style="font-size:28px;color:var(--ombi-accent);margin-bottom:8px;display:block"></i>
        Nothing is currently downloading.
      </div>

      <div *ngFor="let d of downloads" class="ombi-panel" style="margin-bottom:12px"
        [style.borderColor]="isStalled(d) ? 'rgba(255,183,77,.5)' : ''">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:10px;flex-wrap:wrap">
          <div style="min-width:240px;flex:1">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:15px">{{ d.title }}</strong>
              <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(206,147,216,.15);color:#ce93d8;text-transform:uppercase;font-weight:600">{{ d.mediaType }}</span>
              <span *ngIf="isStalled(d)" style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(255,183,77,.16);color:#ffb74d;font-weight:600">
                <i class="fas fa-exclamation-triangle"></i> Stalled / Low Seeds
              </span>
            </div>
            <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">{{ d.releaseTitle }}</div>
          </div>

          <div style="display:flex;align-items:center;gap:14px;font-size:12px;color:var(--ombi-text-muted)">
            <span *ngIf="d.dlSpeedBytes !== undefined">
              <i class="fas fa-tachometer-alt" style="color:var(--ombi-accent)"></i> {{ fmtSpeed(d.dlSpeedBytes) }}
            </span>
            <span *ngIf="d.numSeeds !== undefined && d.numSeeds >= 0">
              <i class="fas fa-seedling" [style.color]="d.numSeeds === 0 ? '#ffb74d' : '#1DE9B6'"></i> {{ d.numSeeds }} seeds
            </span>
            <span>{{ fmtSize(d.sizeBytes - d.sizeLeftBytes) }} / {{ fmtSize(d.sizeBytes) }}</span>
          </div>

          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <ng-container *ngIf="d.downloadId">
              <button class="ombi-btn" style="padding:4px 9px;font-size:11px" (click)="move(d, 'top')" title="Move to top">Top</button>
              <button class="ombi-btn" style="padding:4px 8px;font-size:11px" (click)="move(d, 'up')" title="Move up">&#9650;</button>
              <button class="ombi-btn" style="padding:4px 8px;font-size:11px" (click)="move(d, 'down')" title="Move down">&#9660;</button>
              <button class="ombi-btn" style="padding:4px 9px;font-size:11px" (click)="move(d, 'bottom')" title="Move to bottom">Bottom</button>
            </ng-container>
            <button *ngIf="d.queueId" class="ombi-btn" style="padding:4px 10px;font-size:11px;border-color:rgba(255,183,77,.5);color:#ffb74d"
              (click)="swap(d)" title="Blocklist this release and search for another">
              <i class="fas fa-exchange-alt"></i> Swap Release
            </button>
            <button *ngIf="d.queueId" class="ombi-btn ombi-btn--danger" style="padding:4px 10px;font-size:11px"
              (click)="cancel(d)" title="Cancel and remove">
              <i class="fas fa-times"></i> Cancel
            </button>
          </div>

          <div style="text-align:right;font-size:12px;min-width:110px">
            <strong style="font-size:15px;color:#fff">{{ d.progressPct }}%</strong>
            <span *ngIf="d.timeleft" style="margin-left:8px;color:var(--ombi-text-muted)">ETA {{ d.timeleft }}</span>
            <div style="color:var(--ombi-accent);font-size:11px">{{ d.torrentState || d.status }}</div>
          </div>
        </div>
        <div style="width:100%;height:7px;background:var(--ombi-bg);border-radius:4px;overflow:hidden">
          <div [style.width.%]="d.progressPct"
            [style.background]="isStalled(d) ? '#ffb74d' : 'var(--ombi-accent)'"
            style="height:100%;transition:width .3s"></div>
        </div>
      </div>
    </div>
  `,
})
export class DownloadsComponent implements OnInit, OnDestroy {
  downloads: IDownloadProgress[] = [];
  private timer: any = null;

  constructor(private customMedia: CustomMediaService) {}

  ngOnInit(): void {
    this.refresh();
    this.timer = setInterval(() => this.refresh(), 5000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  refresh(): void {
    this.customMedia.getDownloads().subscribe((d) => (this.downloads = d || []));
  }

  isStalled(d: IDownloadProgress): boolean {
    return d.torrentState === "stalledDL" || (d.numSeeds === 0 && (d.dlSpeedBytes || 0) === 0);
  }

  fmtSpeed(b?: number): string {
    if (!b || b <= 0) return "0 KB/s";
    const mb = b / (1024 * 1024);
    return mb >= 1 ? mb.toFixed(1) + " MB/s" : (b / 1024).toFixed(0) + " KB/s";
  }

  fmtSize(b: number): string {
    if (!b || b <= 0) return "0 GB";
    return (b / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  }

  move(d: IDownloadProgress, action: "top" | "up" | "down" | "bottom"): void {
    if (!d.downloadId) return;
    this.customMedia.setDownloadPriority(d.downloadId, action).subscribe(() => this.refresh());
  }

  swap(d: IDownloadProgress): void {
    if (!d.queueId) return;
    if (!confirm(`Blocklist "${d.releaseTitle || d.title}" and search for another release?`)) return;
    this.customMedia.swapDownload(d.mediaType, d.queueId).subscribe(() => this.refresh());
  }

  cancel(d: IDownloadProgress): void {
    if (!d.queueId) return;
    if (!confirm(`Cancel and remove "${d.releaseTitle || d.title}"?`)) return;
    this.customMedia.cancelDownload(d.mediaType, d.queueId).subscribe(() => this.refresh());
  }
}
