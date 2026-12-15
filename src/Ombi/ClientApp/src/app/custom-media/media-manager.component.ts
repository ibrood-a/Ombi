import { CommonModule } from "@angular/common";
import { Component, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MessageService } from "../services";
import { CustomMediaService, IAutoDeleteEntry, IExclusionItem, IStorageItem, IStorageStatus } from "./custom-media.service";

@Component({
  standalone: true,
  selector: "app-media-manager",
  imports: [CommonModule, FormsModule],
  template: `
    <div class="ombi-page">
      <div class="ombi-page-header">
        <div>
          <h2 class="ombi-page-title">Media Manager</h2>
          <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">
            Storage quota, watched cleanup, retention schedules &amp; watchlist exclusions
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="ombi-btn" [class.ombi-btn--primary]="tab === 'storage'" (click)="tab = 'storage'">Storage &amp; Cleanup</button>
          <button class="ombi-btn" [class.ombi-btn--primary]="tab === 'watched'" (click)="tab = 'watched'">Watched &amp; Safe to Delete</button>
          <button class="ombi-btn" [class.ombi-btn--primary]="tab === 'autodelete'" (click)="openAutoDelete()">Auto-Delete Schedule</button>
          <button class="ombi-btn" [class.ombi-btn--primary]="tab === 'watchlist'" (click)="openWatchlist()">Watchlist &amp; Exclusions</button>
        </div>
      </div>

      <!-- Storage Bar (shared across storage tabs) -->
      <div *ngIf="(tab === 'storage' || tab === 'watched') && storage" class="ombi-panel" style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <span>
            <strong>{{ fmtBytes(storage.usedBytes) }}</strong> used of <strong>{{ fmtBytes(storage.limitBytes) }}</strong>
            <span style="margin-left:8px;font-weight:700"
              [style.color]="storage.pct >= storage.urgentPct ? '#f88a82' : (storage.pct >= storage.warnPct ? '#ffb74d' : 'var(--ombi-accent)')">
              ({{ storage.pct }}%)
            </span>
          </span>
          <div *ngIf="tab === 'storage'" style="display:flex;align-items:center;gap:8px">
            <span style="color:var(--ombi-text-muted);font-size:12px">Rank by:</span>
            <select class="ombi-select" [(ngModel)]="sortBy" (change)="sortStorage()">
              <option value="score">Recommended to Remove</option>
              <option value="size">Size (Largest)</option>
              <option value="lastWatched">Last Watched (Oldest/Never)</option>
              <option value="watchCount">Watch Frequency (Lowest)</option>
              <option value="dateAdded">Date Added (Oldest)</option>
            </select>
          </div>
        </div>
        <div style="width:100%;height:10px;background:var(--ombi-bg);border-radius:6px;overflow:hidden;border:1px solid var(--ombi-border)">
          <div [style.width.%]="storage.pct > 100 ? 100 : storage.pct"
            [style.background]="storage.pct >= storage.urgentPct ? '#f88a82' : (storage.pct >= storage.warnPct ? '#ffb74d' : 'var(--ombi-accent)')"
            style="height:100%;transition:width .3s"></div>
        </div>
      </div>

      <!-- Tab 1: Storage & Cleanup -->
      <div *ngIf="tab === 'storage' && storage" class="ombi-panel" style="padding:0;overflow-x:auto">
        <table class="ombi-table">
          <thead>
            <tr>
              <th>Title</th><th>Type</th><th>Size</th><th>Last Watched</th><th>Watches</th><th>Date Added</th><th></th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let it of sortedStorage">
              <td><strong>{{ it.title }}</strong></td>
              <td><span style="color:var(--ombi-primary);text-transform:uppercase;font-size:11px;font-weight:600">{{ it.mediaType }}</span></td>
              <td>{{ fmtBytes(it.sizeBytes) }}</td>
              <td>{{ it.lastWatched || 'Never' }}</td>
              <td>{{ it.watchCount }}</td>
              <td>{{ it.dateAdded || '-' }}</td>
              <td style="text-align:right">
                <button class="ombi-btn ombi-btn--danger" style="padding:4px 10px;font-size:12px" (click)="removeStorage(it)">Remove</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Tab 2: Watched & Safe to Delete -->
      <div *ngIf="tab === 'watched' && storage">
        <div class="ombi-toolbar" style="justify-content:space-between">
          <span style="font-size:13px;color:var(--ombi-text-muted)">
            Showing <strong>{{ watchedItems.length }}</strong> already-watched items sorted by size &amp; age.
          </span>
          <button class="ombi-btn ombi-btn--danger" [disabled]="!selectedKeys.size || bulkDeleting" (click)="bulkDeleteSelected()">
            <i class="fas fa-trash"></i>
            {{ bulkDeleting ? 'Deleting...' : 'Free Up Selected (' + fmtBytes(selectedBytes) + ')' }}
          </button>
        </div>
        <div class="ombi-panel" style="padding:0;overflow-x:auto">
          <table class="ombi-table">
            <thead>
              <tr>
                <th style="width:36px"><input type="checkbox" [checked]="allWatchedSelected" (change)="toggleAllWatched($event)" /></th>
                <th>Title</th><th>Type</th><th>Size</th><th>Last Watched</th><th>Watches</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let it of watchedItems">
                <td><input type="checkbox" [checked]="isSelected(it)" (change)="toggleSelect(it)" /></td>
                <td><strong>{{ it.title }}</strong></td>
                <td><span style="color:var(--ombi-primary);text-transform:uppercase;font-size:11px;font-weight:600">{{ it.mediaType }}</span></td>
                <td>{{ fmtBytes(it.sizeBytes) }}</td>
                <td>{{ it.lastWatched }}</td>
                <td>{{ it.watchCount }}</td>
              </tr>
              <tr *ngIf="!watchedItems.length">
                <td colspan="6" style="text-align:center;color:var(--ombi-text-muted);padding:24px">No watched items found in Plex yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Tab 3: Auto-Delete Schedule -->
      <div *ngIf="tab === 'autodelete'">
        <div *ngIf="!autoDeleteList.length" class="ombi-panel" style="color:var(--ombi-text-muted);text-align:center;padding:32px">
          No items scheduled for auto-deletion.
        </div>
        <div *ngFor="let x of autoDeleteList" class="ombi-panel" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:10px">
          <div>
            <strong>{{ x.title }}</strong>
            <span style="margin-left:8px;font-size:11px;color:var(--ombi-primary);text-transform:uppercase;font-weight:600">[{{ x.mediaType }}]</span>
            <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">
              {{ x.mode === 'watched' ? 'Deletes ' + x.daysAfterWatch + ' days after watched' : 'Deletes on: ' + x.deleteAt }}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="ombi-btn" style="padding:5px 10px;font-size:12px" (click)="extendEntry(x, 7)">+7d</button>
            <button class="ombi-btn" style="padding:5px 10px;font-size:12px" (click)="extendEntry(x, 30)">+30d</button>
            <button class="ombi-btn ombi-btn--danger" style="padding:5px 12px;font-size:12px" (click)="cancelAutoDelete(x)">
              <i class="fas fa-thumbtack"></i> Pin (Keep Forever)
            </button>
          </div>
        </div>
      </div>

      <!-- Tab 4: Watchlist Sync & Exclusions -->
      <div *ngIf="tab === 'watchlist'">
        <div class="ombi-toolbar" style="justify-content:space-between">
          <div style="font-size:13px;color:var(--ombi-text-muted)">
            Deleted items are automatically added to Radarr/Sonarr exclusions so Plex Watchlist sync won't re-download them.
          </div>
          <button class="ombi-btn ombi-btn--primary" [disabled]="syncingWatchlist" (click)="triggerWatchlistSync()">
            <i class="fas fa-sync-alt"></i> {{ syncingWatchlist ? 'Syncing...' : 'Sync Plex Watchlist Now' }}
          </button>
        </div>

        <div class="ombi-panel" style="padding:0;overflow-x:auto">
          <table class="ombi-table">
            <thead>
              <tr><th>Title</th><th>Type</th><th>External ID</th><th></th></tr>
            </thead>
            <tbody>
              <tr *ngFor="let ex of exclusions">
                <td><strong>{{ ex.title }}</strong> <span *ngIf="ex.year" style="color:var(--ombi-text-muted)">({{ ex.year }})</span></td>
                <td><span style="color:var(--ombi-primary);text-transform:uppercase;font-size:11px;font-weight:600">{{ ex.mediaType }}</span></td>
                <td style="color:var(--ombi-text-muted)">{{ ex.externalId }}</td>
                <td style="text-align:right">
                  <button class="ombi-btn" style="padding:4px 10px;font-size:12px" (click)="unexclude(ex)">Un-exclude</button>
                </td>
              </tr>
              <tr *ngIf="!exclusions.length">
                <td colspan="4" style="text-align:center;color:var(--ombi-text-muted);padding:24px">No excluded titles.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class MediaManagerComponent implements OnInit {
  tab: "storage" | "watched" | "autodelete" | "watchlist" = "storage";
  storage: IStorageStatus | null = null;
  sortedStorage: IStorageItem[] = [];
  watchedItems: IStorageItem[] = [];
  selectedKeys = new Set<string>();
  bulkDeleting = false;
  sortBy = "score";
  autoDeleteList: IAutoDeleteEntry[] = [];
  exclusions: IExclusionItem[] = [];
  syncingWatchlist = false;

  constructor(private customMedia: CustomMediaService, private messageService: MessageService) {}

  ngOnInit(): void {
    this.loadStorage();
  }

  loadStorage(): void {
    this.customMedia.getStorage().subscribe((st) => {
      this.storage = st;
      this.sortStorage();
      this.watchedItems = (st?.items || [])
        .filter((x) => x.watchCount > 0)
        .sort((a, b) => b.sizeBytes - a.sizeBytes);
      this.selectedKeys.clear();
    });
  }

  openAutoDelete(): void {
    this.tab = "autodelete";
    this.customMedia.getAutoDelete().subscribe((list) => (this.autoDeleteList = list || []));
  }

  openWatchlist(): void {
    this.tab = "watchlist";
    this.customMedia.getExclusions().subscribe((list) => (this.exclusions = list || []));
  }

  triggerWatchlistSync(): void {
    this.syncingWatchlist = true;
    this.customMedia.syncWatchlist().subscribe({
      next: () => {
        this.syncingWatchlist = false;
        this.messageService.send("Plex Watchlist sync triggered in Radarr & Sonarr!", "Ok");
      },
      error: () => (this.syncingWatchlist = false),
    });
  }

  unexclude(ex: IExclusionItem): void {
    this.customMedia.deleteExclusion(ex.mediaType, ex.id).subscribe(() => this.openWatchlist());
  }

  async extendEntry(x: IAutoDeleteEntry, days: number): Promise<void> {
    await this.customMedia.quickExtendAutoDelete(x.mediaType, x.externalId, x.title, days);
    this.openAutoDelete();
  }

  cancelAutoDelete(x: IAutoDeleteEntry): void {
    this.customMedia.cancelAutoDelete(x.mediaType, x.externalId).subscribe(() => this.openAutoDelete());
  }

  private keyOf(it: IStorageItem): string {
    return `${it.mediaType}:${it.id}`;
  }

  isSelected(it: IStorageItem): boolean {
    return this.selectedKeys.has(this.keyOf(it));
  }

  toggleSelect(it: IStorageItem): void {
    const k = this.keyOf(it);
    if (this.selectedKeys.has(k)) this.selectedKeys.delete(k);
    else this.selectedKeys.add(k);
  }

  get allWatchedSelected(): boolean {
    return this.watchedItems.length > 0 && this.watchedItems.every((x) => this.isSelected(x));
  }

  toggleAllWatched(ev: any): void {
    if (ev.target.checked) this.watchedItems.forEach((x) => this.selectedKeys.add(this.keyOf(x)));
    else this.selectedKeys.clear();
  }

  get selectedBytes(): number {
    return this.watchedItems.filter((x) => this.isSelected(x)).reduce((sum, x) => sum + (x.sizeBytes || 0), 0);
  }

  bulkDeleteSelected(): void {
    const targets = this.watchedItems.filter((x) => this.isSelected(x)).map((x) => ({ mediaType: x.mediaType, id: x.id }));
    if (!targets.length) return;
    if (!confirm(`Delete ${targets.length} watched items (${this.fmtBytes(this.selectedBytes)}) from disk?`)) return;
    this.bulkDeleting = true;
    this.customMedia.bulkDeleteStorage(targets).subscribe({
      next: () => {
        this.bulkDeleting = false;
        this.loadStorage();
        this.messageService.send(`Freed up space by deleting ${targets.length} items.`, "Ok");
      },
      error: () => (this.bulkDeleting = false),
    });
  }

  sortStorage(): void {
    if (!this.storage) return;
    const items = [...(this.storage.items || [])];
    items.sort((a, b) => {
      if (this.sortBy === "size") return b.sizeBytes - a.sizeBytes;
      if (this.sortBy === "watchCount") return a.watchCount - b.watchCount;
      if (this.sortBy === "lastWatched") return (a.lastWatched || "0000-00-00").localeCompare(b.lastWatched || "0000-00-00");
      if (this.sortBy === "dateAdded") return (a.dateAdded || "9999-99-99").localeCompare(b.dateAdded || "9999-99-99");
      return b.score - a.score;
    });
    this.sortedStorage = items;
  }

  removeStorage(it: IStorageItem): void {
    if (!confirm(`Delete ${it.title} and its files from disk?`)) return;
    this.customMedia.deleteStorageItem(it.mediaType, it.id).subscribe((st) => {
      this.storage = st;
      this.sortStorage();
    });
  }

  fmtBytes(b: number): string {
    if (!b || b <= 0) return "0 GB";
    const gb = b / (1024 * 1024 * 1024);
    return gb >= 1024 ? (gb / 1024).toFixed(2) + " TB" : gb.toFixed(1) + " GB";
  }
}
