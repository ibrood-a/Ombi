import { CommonModule } from "@angular/common";
import { Component, Inject, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { CustomMediaService, IStorageItem, IStorageStatus } from "./custom-media.service";

export interface IStorageDialogData {
  status: IStorageStatus;
  allowContinue: boolean;
}

@Component({
  standalone: true,
  selector: "app-storage-dialog",
  imports: [CommonModule, FormsModule, MatDialogModule],
  template: `
    <div style="padding: 20px; background: var(--surface-card, #1e1e1e); color: var(--text-color, rgba(255,255,255,.87)); font-family: var(--font-family, Roboto, sans-serif);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <h2 style="margin:0;font-size:18px;font-weight:500">Storage Limit &amp; Cleanup</h2>
        <button (click)="close(false)" style="background:transparent;border:none;color:#aaa;font-size:20px;cursor:pointer">&times;</button>
      </div>

      <div *ngIf="status.pct >= status.blockPct" style="padding:10px 12px;border-radius:4px;background:rgba(244,67,54,.15);border:1px solid #f44336;color:#f88a82;margin-bottom:12px;font-size:13px">
        <strong>Storage limit reached ({{ status.pct }}%).</strong> Remove old or unwatched media before requesting.
      </div>
      <div *ngIf="status.pct >= status.urgentPct && status.pct < status.blockPct" style="padding:10px 12px;border-radius:4px;background:rgba(253,126,20,.15);border:1px solid #fd7e14;color:#ffc107;margin-bottom:12px;font-size:13px">
        <strong>Storage is at {{ status.pct }}%!</strong> Consider removing old or unwatched media below.
      </div>
      <div *ngIf="status.pct >= status.warnPct && status.pct < status.urgentPct" style="padding:10px 12px;border-radius:4px;background:rgba(255,193,7,.12);border:1px solid #ffc107;color:#ffd54f;margin-bottom:12px;font-size:13px">
        <strong>Storage is at {{ status.pct }}%.</strong> Review large or unwatched items below, or continue your request.
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:8px">
        <span><strong>{{ fmtBytes(status.usedBytes) }}</strong> used of <strong>{{ fmtBytes(status.limitBytes) }}</strong> ({{ status.pct }}%)</span>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:var(--text-color-secondary,rgba(255,255,255,.6));font-size:12px">Rank by:</span>
          <select [(ngModel)]="sortBy" (change)="sortItems()" style="background:var(--surface-ground,#121212);color:var(--text-color,#fff);border:1px solid var(--surface-border,hsla(0,0%,100%,.12));border-radius:4px;padding:4px 8px;font-size:12px">
            <option value="score">Recommended to Remove</option>
            <option value="size">Size (Largest)</option>
            <option value="lastWatched">Last Watched (Oldest/Never)</option>
            <option value="watchCount">Watch Frequency (Lowest)</option>
            <option value="dateAdded">Date Added (Oldest)</option>
          </select>
        </div>
      </div>

      <div style="width:100%;height:10px;background:var(--surface-ground,#121212);border-radius:6px;overflow:hidden;border:1px solid var(--surface-border,hsla(0,0%,100%,.12));margin-bottom:14px">
        <div [style.width.%]="min100(status.pct)" [style.background]="barColor()" style="height:100%;transition:width .25s"></div>
      </div>

      <div style="overflow:auto;max-height:46vh">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr style="color:var(--text-color-secondary,rgba(255,255,255,.6));font-size:12px;text-align:left">
              <th style="padding:8px">Title</th>
              <th style="padding:8px">Type</th>
              <th style="padding:8px">Size</th>
              <th style="padding:8px">Last Watched</th>
              <th style="padding:8px">Watches</th>
              <th style="padding:8px">Date Added</th>
              <th style="padding:8px"></th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let it of sortedItems" style="border-top:1px solid var(--surface-border,hsla(0,0%,100%,.12))">
              <td style="padding:8px"><strong>{{ it.title }}</strong></td>
              <td style="padding:8px;color:var(--primary-color,#ce93d8)">{{ it.mediaType }}</td>
              <td style="padding:8px">{{ fmtBytes(it.sizeBytes) }}</td>
              <td style="padding:8px">{{ it.lastWatched || 'Never' }}</td>
              <td style="padding:8px">{{ it.watchCount }}</td>
              <td style="padding:8px">{{ it.dateAdded || '-' }}</td>
              <td style="padding:8px;text-align:right">
                <button (click)="removeItem(it)" [disabled]="deletingId === it.id" style="background:transparent;border:1px solid #ab2f26;color:#f88a82;border-radius:4px;padding:4px 10px;font-size:12px;cursor:pointer">
                  {{ deletingId === it.id ? 'Deleting...' : 'Remove' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px">
        <button (click)="close(false)" style="background:var(--surface-overlay,#262626);color:var(--text-color,#fff);border:1px solid var(--surface-border,hsla(0,0%,100%,.12));border-radius:4px;padding:7px 14px;cursor:pointer">Close</button>
        <button *ngIf="data.allowContinue && status.pct < status.blockPct" (click)="close(true)" style="background:var(--primary-color,#ce93d8);color:#121212;border:none;border-radius:4px;padding:7px 14px;font-weight:600;cursor:pointer">Continue Request Anyway</button>
      </div>
    </div>
  `,
})
export class StorageDialogComponent implements OnInit {
  public status: IStorageStatus;
  public sortedItems: IStorageItem[] = [];
  public sortBy = "score";
  public deletingId: number | null = null;

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: IStorageDialogData,
    private dialogRef: MatDialogRef<StorageDialogComponent>,
    private customMedia: CustomMediaService
  ) {
    this.status = data.status;
  }

  ngOnInit(): void {
    this.sortItems();
  }

  min100(v: number): number {
    return Math.min(100, v || 0);
  }

  barColor(): string {
    if (this.status.pct >= this.status.blockPct) return "#f44336";
    if (this.status.pct >= this.status.urgentPct) return "#fd7e14";
    if (this.status.pct >= this.status.warnPct) return "#ffc107";
    return "var(--primary-color, #ce93d8)";
  }

  fmtBytes(b: number): string {
    if (!b || b <= 0) return "0 GB";
    const gb = b / (1024 * 1024 * 1024);
    return gb >= 1024 ? (gb / 1024).toFixed(2) + " TB" : gb.toFixed(1) + " GB";
  }

  sortItems(): void {
    const items = [...(this.status.items || [])];
    items.sort((a, b) => {
      if (this.sortBy === "size") return b.sizeBytes - a.sizeBytes;
      if (this.sortBy === "watchCount") return a.watchCount - b.watchCount;
      if (this.sortBy === "lastWatched") return (a.lastWatched || "0000-00-00").localeCompare(b.lastWatched || "0000-00-00");
      if (this.sortBy === "dateAdded") return (a.dateAdded || "9999-99-99").localeCompare(b.dateAdded || "9999-99-99");
      return b.score - a.score;
    });
    this.sortedItems = items;
  }

  removeItem(it: IStorageItem): void {
    if (!confirm(`Delete ${it.title} and its files from disk?`)) return;
    this.deletingId = it.id;
    this.customMedia.deleteStorageItem(it.mediaType, it.id).subscribe({
      next: (updated) => {
        this.status = updated;
        this.deletingId = null;
        this.sortItems();
      },
      error: () => {
        this.deletingId = null;
      },
    });
  }

  close(cont: boolean): void {
    this.dialogRef.close(cont);
  }
}
