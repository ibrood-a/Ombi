import { CommonModule } from "@angular/common";
import { Component, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { CustomMediaService, ILibraryItem } from "./custom-media.service";

@Component({
  standalone: true,
  selector: "app-library",
  imports: [CommonModule, FormsModule],
  template: `
    <div class="ombi-page">
      <div class="ombi-page-header">
        <div>
          <h2 class="ombi-page-title">Library ({{ filtered.length }})</h2>
          <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">
            All movies &amp; TV shows in Radarr/Sonarr — see what was synced from Watchlist vs added manually
          </div>
        </div>
        <button class="ombi-btn" (click)="load()">
          <i class="fas fa-sync-alt"></i> Refresh
        </button>
      </div>

      <div class="ombi-toolbar">
        <button class="ombi-pill" [class.active]="sourceFilter === 'all'" (click)="sourceFilter = 'all'">All ({{ items.length }})</button>
        <button class="ombi-pill" [class.active]="sourceFilter === 'watchlist'" (click)="sourceFilter = 'watchlist'">
          <i class="fas fa-bookmark"></i> Synced from Watchlist ({{ watchlistCount }})
        </button>
        <button class="ombi-pill" [class.active]="sourceFilter === 'manual'" (click)="sourceFilter = 'manual'">
          <i class="fas fa-user"></i> Added Manually ({{ manualCount }})
        </button>
        <input class="ombi-input" [(ngModel)]="searchText" placeholder="Filter by title or user..." style="flex:1;min-width:180px" />
        <select class="ombi-select" [(ngModel)]="typeFilter">
          <option value="all">Movies &amp; TV</option>
          <option value="movie">Movies Only</option>
          <option value="tv">TV Only</option>
        </select>
        <select class="ombi-select" [(ngModel)]="sortBy">
          <option value="dateAdded">Sort: Recently Added</option>
          <option value="title">Sort: Title (A–Z)</option>
          <option value="size">Sort: Size (Largest)</option>
        </select>
      </div>

      <div *ngIf="loading" style="color:var(--ombi-text-muted);padding:20px 0">Loading library...</div>

      <div *ngIf="!loading" class="ombi-poster-grid">
        <div *ngFor="let it of filtered" class="ombi-poster-card" (click)="openDetails(it)">
          <div style="position:relative">
            <img *ngIf="it.poster" [src]="it.poster" style="width:100%;aspect-ratio:2/3;object-fit:cover;display:block;background:#0b141a" />
            <div *ngIf="!it.poster" style="width:100%;aspect-ratio:2/3;background:#0b141a;display:flex;align-items:center;justify-content:center;color:#666;font-size:12px">No Poster</div>
            <div style="position:absolute;top:8px;left:8px;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);font-size:10.5px;font-weight:700;padding:3px 7px;border-radius:4px"
              [style.color]="it.source === 'watchlist' ? '#1DE9B6' : '#ce93d8'">
              {{ it.source === 'watchlist' ? 'Watchlist' : 'Manual' }}
            </div>
            <div style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);font-size:10.5px;font-weight:600;padding:3px 7px;border-radius:4px"
              [style.color]="it.hasFile ? '#1DE9B6' : '#ffb74d'">
              {{ it.hasFile ? (it.epProgress || 'Downloaded') : 'Queued / Missing' }}
            </div>
          </div>
          <div style="padding:10px 12px">
            <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" [title]="it.title">{{ it.title }}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--ombi-text-muted);margin-top:4px">
              <span>{{ it.year || '' }} • {{ it.mediaType.toUpperCase() }}</span>
              <span>{{ fmtSize(it.sizeBytes) }}</span>
            </div>
            <div *ngIf="it.requestedBy" style="font-size:11px;color:var(--ombi-text-muted);margin-top:3px">
              by <strong style="color:var(--ombi-text)">{{ it.requestedBy }}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LibraryComponent implements OnInit {
  items: ILibraryItem[] = [];
  loading = true;
  sourceFilter: "all" | "watchlist" | "manual" = "all";
  typeFilter: "all" | "movie" | "tv" = "all";
  sortBy: "dateAdded" | "title" | "size" = "dateAdded";
  searchText = "";

  constructor(private customMedia: CustomMediaService, private router: Router) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.customMedia.getLibrary().subscribe({
      next: (res) => { this.items = res || []; this.loading = false; },
      error: () => { this.loading = false; },
    });
  }

  get watchlistCount(): number {
    return this.items.filter((x) => x.source === "watchlist").length;
  }

  get manualCount(): number {
    return this.items.filter((x) => x.source !== "watchlist").length;
  }

  get filtered(): ILibraryItem[] {
    const q = this.searchText.trim().toLowerCase();
    let list = this.items.filter((x) => {
      if (this.sourceFilter !== "all" && x.source !== this.sourceFilter) return false;
      if (this.typeFilter !== "all" && x.mediaType !== this.typeFilter) return false;
      if (q && !(x.title.toLowerCase().includes(q) || (x.requestedBy || "").toLowerCase().includes(q))) return false;
      return true;
    });
    list.sort((a, b) => {
      if (this.sortBy === "title") return a.title.localeCompare(b.title);
      if (this.sortBy === "size") return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      return (b.dateAdded || "").localeCompare(a.dateAdded || "");
    });
    return list;
  }

  openDetails(it: ILibraryItem): void {
    if (!it.externalId) return;
    this.router.navigate(["/details", it.mediaType, it.externalId]);
  }

  fmtSize(b: number): string {
    if (!b || b <= 0) return "0 GB";
    return (b / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  }
}
