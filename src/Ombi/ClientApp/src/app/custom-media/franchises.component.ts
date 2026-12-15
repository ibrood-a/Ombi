import { AuthService } from "../auth/auth.service";
import { CommonModule } from "@angular/common";
import { Component, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { MessageService, RequestService } from "../services";
import { RequestServiceV2 } from "../services/requestV2.service";
import { CustomMediaService, ICustomGroup, IFranchiseItem } from "./custom-media.service";
import { TrailerDialogComponent } from "./trailer-dialog.component";

@Component({
  standalone: true,
  selector: "app-franchises",
  imports: [CommonModule, FormsModule],
  template: `
    <div class="ombi-page">
      <div class="ombi-page-header">
        <div>
          <h2 class="ombi-page-title">Franchises &amp; Collections</h2>
          <div style="font-size:12px;color:var(--ombi-text-muted);margin-top:3px">
            Browse universes, sagas, genres &amp; custom groups — request missing or sync owned items to Plex
          </div>
        </div>
        <button *ngIf="isStrictAdmin" class="ombi-btn" (click)="showNewGroup = !showNewGroup" style="border-color:var(--ombi-accent);color:var(--ombi-accent)">
          <i class="fas fa-plus"></i> New Custom Group
        </button>
      </div>

      <!-- New Custom Group Creator -->
      <div *ngIf="showNewGroup" class="ombi-toolbar">
        <input class="ombi-input" [(ngModel)]="newGroup.name" placeholder="Group name (e.g. 90s Sci-Fi)" />
        <select class="ombi-select" [(ngModel)]="newGroup.genreId">
          <option value="">Any Genre (Keyword Search)</option>
          <option *ngFor="let g of genres" [value]="g.id">{{ g.name }}</option>
        </select>
        <input class="ombi-input" *ngIf="!newGroup.genreId" [(ngModel)]="newGroup.query" placeholder="Keyword / Franchise" />
        <input class="ombi-input" *ngIf="newGroup.genreId" type="number" [(ngModel)]="newGroup.minYear" placeholder="From year" style="width:100px" />
        <input class="ombi-input" *ngIf="newGroup.genreId" type="number" [(ngModel)]="newGroup.maxYear" placeholder="To year" style="width:100px" />
        <button class="ombi-btn ombi-btn--primary" (click)="saveNewGroup()">Save Group</button>
      </div>

      <!-- Franchises -->
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--ombi-text-muted);margin-bottom:8px">Franchises</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
        <button *ngFor="let p of presets" class="ombi-pill" [class.active]="activeLabel === p" (click)="selectPreset(p)">{{ p }}</button>
      </div>

      <!-- Sagas -->
      <div *ngIf="activeSagas.length" class="ombi-toolbar" style="margin-bottom:14px">
        <span style="font-size:12px;color:var(--ombi-accent);font-weight:600;margin-right:4px">Saga / Era:</span>
        <button *ngFor="let sg of activeSagas" class="ombi-pill" [class.active]="activeSaga === sg" (click)="selectSaga(sg)">{{ sg }}</button>
      </div>

      <!-- Genres -->
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--ombi-text-muted);margin-bottom:8px">Genres</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
        <button *ngFor="let g of genres" class="ombi-pill" [class.active]="activeLabel === g.name" (click)="selectGenre(g)">{{ g.name }}</button>
      </div>

      <!-- Custom Saved Groups -->
      <div *ngIf="customGroups.length" style="margin-bottom:14px">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--ombi-text-muted);margin-bottom:8px">Custom Groups</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <div *ngFor="let cg of customGroups" class="ombi-pill" [class.active]="activeLabel === cg.name" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px">
            <span (click)="selectCustomGroup(cg)" style="cursor:pointer">{{ cg.name }}</span>
            <span *ngIf="isStrictAdmin" (click)="removeGroup(cg)" style="cursor:pointer;opacity:.65;font-weight:700">&times;</span>
          </div>
        </div>
      </div>

      <!-- Search + Sort/Filter Toolbar -->
      <div class="ombi-toolbar">
        <input class="ombi-input" [(ngModel)]="query" (keydown.enter)="search()" placeholder="Search any franchise or universe..." style="flex:1;min-width:200px" />
        <button class="ombi-btn ombi-btn--primary" (click)="search()">
          <i class="fas fa-search"></i> Search
        </button>
        <select class="ombi-select" [(ngModel)]="sortBy">
          <option value="year">Sort: Release Year</option>
          <option value="rating">Sort: Rating (High → Low)</option>
          <option value="popularity">Sort: Popularity</option>
          <option value="title">Sort: Title (A–Z)</option>
        </select>
        <select class="ombi-select" [(ngModel)]="statusFilter">
          <option value="all">Status: All</option>
          <option value="missing">Status: Missing Only</option>
          <option value="library">Status: In Library</option>
        </select>
        <select class="ombi-select" [(ngModel)]="minRating">
          <option [ngValue]="0">Rating: Any</option>
          <option [ngValue]="6">Rating: 6.0+</option>
          <option [ngValue]="7">Rating: 7.0+</option>
          <option [ngValue]="8">Rating: 8.0+</option>
        </select>
        <select class="ombi-select" [(ngModel)]="typeFilter">
          <option value="all">Type: Movies &amp; TV</option>
          <option value="movie">Type: Movies Only</option>
          <option value="tv">Type: TV Only</option>
        </select>
      </div>

      <!-- Bulk Request Missing & Sync to Plex -->
      <div *ngIf="!loading && (movies.length || shows.length)" class="ombi-toolbar" style="justify-content:space-between">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <ng-container *ngIf="missingCount > 0">
            <span style="font-size:13px"><strong>{{ missingCount }}</strong> items not in library</span>
            <select *ngIf="isStrictAdmin" class="ombi-select" [(ngModel)]="customMedia.autoDeleteDays">
              <option value="">Auto-delete: Keep forever</option>
              <option value="watched:3">3 days after watched</option>
              <option value="watched:7">7 days after watched</option>
              <option value="watched:14">14 days after watched</option>
              <option value="watched:30">30 days after watched</option>
              <option value="7">In 7 days</option>
              <option value="14">In 14 days</option>
              <option value="30">In 30 days</option>
              <option value="90">In 90 days</option>
            </select>
            <button class="ombi-btn ombi-btn--primary" (click)="requestAllMissing()" [disabled]="bulkBusy">
              {{ bulkBusy ? bulkStatus : 'Request All Missing (' + missingCount + ')' }}
            </button>
          </ng-container>
        </div>
        <button *ngIf="isStrictAdmin" class="ombi-btn" (click)="syncToPlex()" [disabled]="plexSyncing" style="border-color:var(--ombi-accent);color:var(--ombi-accent)">
          <i class="fas fa-sync"></i> {{ plexSyncing ? 'Syncing to Plex...' : 'Sync to Plex Collection' }}
        </button>
      </div>

      <div *ngIf="loading" style="color:var(--ombi-text-muted);padding:20px 0">Loading {{ activeLabel || query }}...</div>

      <div *ngIf="!loading && (filteredMovies.length || filteredShows.length)">
        <ng-container *ngIf="typeFilter !== 'tv' && filteredMovies.length">
          <h3 style="font-size:17px;font-weight:600;margin:8px 0 12px">Movies ({{ filteredMovies.length }})</h3>
          <div class="ombi-poster-grid" style="margin-bottom:28px">
            <div *ngFor="let m of filteredMovies" class="ombi-poster-card" (click)="openDetails('movie', m.id)">
              <div style="position:relative">
                <img *ngIf="m.poster" [src]="m.poster" style="width:100%;aspect-ratio:2/3;object-fit:cover;display:block;background:#0b141a" />
                <div *ngIf="!m.poster" style="width:100%;aspect-ratio:2/3;background:#0b141a;display:flex;align-items:center;justify-content:center;color:#666;font-size:12px">No Poster</div>
                <div *ngIf="m.rating && m.rating > 0" style="position:absolute;top:8px;left:8px;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);color:#ffd740;font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px">
                  <i class="fas fa-star"></i> {{ m.rating | number:'1.1-1' }}
                </div>
                <div style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px"
                  [style.color]="m.inLibrary ? '#1DE9B6' : '#ce93d8'">
                  {{ m.inLibrary ? 'In Plex' : 'Missing' }}
                </div>
                <button type="button" (click)="openTrailer($event, 'movie', m)" title="Watch Trailer"
                  style="position:absolute;bottom:8px;right:8px;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(15,23,31,.85);color:#1DE9B6;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:11px">
                  <i class="fas fa-play"></i>
                </button>
              </div>
              <div style="padding:10px 12px">
                <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" [title]="m.title">{{ m.title }}</div>
                <div style="font-size:11.5px;color:var(--ombi-text-muted);margin-top:3px">{{ m.year }}</div>
              </div>
            </div>
          </div>
        </ng-container>

        <ng-container *ngIf="typeFilter !== 'movie' && filteredShows.length">
          <h3 style="font-size:17px;font-weight:600;margin:8px 0 12px">TV Shows ({{ filteredShows.length }})</h3>
          <div class="ombi-poster-grid">
            <div *ngFor="let s of filteredShows" class="ombi-poster-card" (click)="openDetails('tv', s.id)">
              <div style="position:relative">
                <img *ngIf="s.poster" [src]="s.poster" style="width:100%;aspect-ratio:2/3;object-fit:cover;display:block;background:#0b141a" />
                <div *ngIf="!s.poster" style="width:100%;aspect-ratio:2/3;background:#0b141a;display:flex;align-items:center;justify-content:center;color:#666;font-size:12px">No Poster</div>
                <div *ngIf="s.rating && s.rating > 0" style="position:absolute;top:8px;left:8px;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);color:#ffd740;font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px">
                  <i class="fas fa-star"></i> {{ s.rating | number:'1.1-1' }}
                </div>
                <div style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px"
                  [style.color]="s.inLibrary ? '#1DE9B6' : '#ce93d8'">
                  {{ s.inLibrary ? 'In Plex' : 'Missing' }}
                </div>
                <button type="button" (click)="openTrailer($event, 'tv', s)" title="Watch Trailer"
                  style="position:absolute;bottom:8px;right:8px;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(15,23,31,.85);color:#1DE9B6;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:11px">
                  <i class="fas fa-play"></i>
                </button>
              </div>
              <div style="padding:10px 12px">
                <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" [title]="s.title">{{ s.title }}</div>
                <div style="font-size:11.5px;color:var(--ombi-text-muted);margin-top:3px">{{ s.year }}</div>
              </div>
            </div>
          </div>
        </ng-container>
      </div>
    </div>
  `,
})
export class FranchisesComponent implements OnInit {
  presets = ["Star Wars", "Marvel", "DC", "Harry Potter", "Lord of the Rings", "Star Trek", "Jurassic", "Fast & Furious", "John Wick"];
  sagasMap: Record<string, string[]> = {
    "Marvel": ["All MCU", "Infinity Saga", "Multiverse Saga", "Avengers", "Spider-Man", "X-Men"],
    "Star Wars": ["All", "Original Trilogy", "Prequel Trilogy", "Sequel Trilogy", "A Star Wars Story"],
    "DC": ["All", "Dark Knight", "DCEU"],
  };
  genres = [
    { id: "28", name: "Action" }, { id: "35", name: "Comedy" }, { id: "27", name: "Horror" },
    { id: "878", name: "Sci-Fi" }, { id: "16", name: "Animation" }, { id: "53", name: "Thriller" },
    { id: "80", name: "Crime" }, { id: "14", name: "Fantasy" }, { id: "99", name: "Documentary" }
  ];

  customGroups: ICustomGroup[] = [];
  showNewGroup = false;
  newGroup: ICustomGroup = { name: "", genreId: "", query: "", minYear: null, maxYear: null };

  query = "";
  activeLabel = "";
  activeSagas: string[] = [];
  activeSaga = "";
  loading = false;
  movies: IFranchiseItem[] = [];
  shows: IFranchiseItem[] = [];
  sortBy: "year" | "rating" | "popularity" | "title" = "year";
  statusFilter: "all" | "missing" | "library" = "all";
  minRating = 0;
  typeFilter: "all" | "movie" | "tv" = "all";
  bulkBusy = false;
  bulkStatus = "";
  plexSyncing = false;

  get missingCount(): number {
    return this.movies.filter((m) => !m.inLibrary).length + this.shows.filter((s) => !s.inLibrary).length;
  }

  get filteredMovies(): IFranchiseItem[] {
    return this.applyFilterSort(this.movies);
  }

  get filteredShows(): IFranchiseItem[] {
    return this.applyFilterSort(this.shows);
  }

  private applyFilterSort(items: IFranchiseItem[]): IFranchiseItem[] {
    let list = [...items];
    if (this.statusFilter === "missing") list = list.filter((x) => !x.inLibrary);
    else if (this.statusFilter === "library") list = list.filter((x) => x.inLibrary);
    if (this.minRating > 0) list = list.filter((x) => (x.rating || 0) >= this.minRating);

    list.sort((a, b) => {
      if (this.sortBy === "rating") return (b.rating || 0) - (a.rating || 0);
      if (this.sortBy === "popularity") return (b.popularity || 0) - (a.popularity || 0);
      if (this.sortBy === "title") return (a.title || "").localeCompare(b.title || "");
      return (a.year || 0) - (b.year || 0);
    });
    return list;
  }

  constructor(
    public customMedia: CustomMediaService,
    private requestService: RequestService,
    private requestServiceV2: RequestServiceV2,
    private messageService: MessageService,
    private dialog: MatDialog,
    private router: Router,
    private auth: AuthService
  ) {}

  // Group edits and Plex collection sync are Admin-only on the server.
  get isStrictAdmin(): boolean { return this.auth.hasRole('admin'); }

  ngOnInit(): void {
    this.customMedia.getGroups().subscribe((g) => (this.customGroups = g || []));
  }

  openTrailer(ev: Event, mediaType: "movie" | "tv", item: IFranchiseItem): void {
    ev.stopPropagation();
    this.dialog.open(TrailerDialogComponent, {
      width: "820px",
      maxWidth: "95vw",
      data: { mediaType, id: item.id, title: item.title },
      panelClass: "modal-panel",
    });
  }

  selectPreset(p: string): void {
    this.activeLabel = p;
    this.query = p;
    this.activeSagas = this.sagasMap[p] || [];
    if (this.activeSagas.length) {
      this.selectSaga(this.activeSagas[0]);
    } else {
      this.activeSaga = "";
      this.search();
    }
  }

  selectSaga(sg: string): void {
    this.activeSaga = sg;
    this.loading = true;
    this.customMedia.getSaga(this.activeLabel, sg).subscribe({
      next: (res) => { this.movies = res.movies || []; this.shows = res.shows || []; this.loading = false; },
      error: () => { this.loading = false; },
    });
  }

  selectGenre(g: { id: string; name: string }): void {
    this.activeLabel = g.name;
    this.activeSagas = [];
    this.activeSaga = "";
    this.loading = true;
    this.customMedia.getGenre(g.id).subscribe({
      next: (res) => { this.movies = res.movies || []; this.shows = res.shows || []; this.loading = false; },
      error: () => { this.loading = false; },
    });
  }

  selectCustomGroup(cg: ICustomGroup): void {
    this.activeLabel = cg.name;
    this.activeSagas = [];
    this.activeSaga = "";
    this.loading = true;
    if (cg.genreId) {
      this.customMedia.getGenre(cg.genreId, cg.minYear, cg.maxYear).subscribe({
        next: (res) => { this.movies = res.movies || []; this.shows = res.shows || []; this.loading = false; },
        error: () => { this.loading = false; },
      });
    } else {
      this.query = cg.query || cg.name;
      this.search();
    }
  }

  saveNewGroup(): void {
    if (!this.newGroup.name.trim()) return;
    this.customMedia.saveGroup(this.newGroup).subscribe((list) => {
      this.customGroups = list || [];
      this.newGroup = { name: "", genreId: "", query: "", minYear: null, maxYear: null };
      this.showNewGroup = false;
    });
  }

  removeGroup(cg: ICustomGroup): void {
    if (!cg.id) return;
    this.customMedia.deleteGroup(cg.id).subscribe((list) => (this.customGroups = list || []));
  }

  search(): void {
    if (!this.query.trim()) return;
    this.activeLabel = this.query.trim();
    this.activeSagas = this.sagasMap[this.activeLabel] || [];
    this.loading = true;
    this.customMedia.getFranchise(this.query.trim()).subscribe({
      next: (res) => { this.movies = res.movies || []; this.shows = res.shows || []; this.loading = false; },
      error: () => { this.loading = false; },
    });
  }

  async requestAllMissing(): Promise<void> {
    if (!(await this.customMedia.canProceedWithStorage(this.dialog))) return;
    const missingMovies = this.movies.filter((m) => !m.inLibrary);
    const missingShows = this.shows.filter((s) => !s.inLibrary);
    const total = missingMovies.length + missingShows.length;
    if (!total) return;

    this.bulkBusy = true;
    let done = 0;
    for (const m of missingMovies) {
      done++;
      this.bulkStatus = `Requesting ${done}/${total}...`;
      try {
        const res = await firstValueFrom(this.requestService.requestMovie({ theMovieDbId: m.id, languageCode: "en", is4KRequest: false, requestOnBehalf: undefined, rootFolderOverride: undefined, qualityPathOverride: undefined }));
        if (res.result) await this.customMedia.savePendingAutoDelete("movie", m.id, m.title);
      } catch {}
    }
    for (const s of missingShows) {
      done++;
      this.bulkStatus = `Requesting ${done}/${total}...`;
      try {
        const res = await firstValueFrom(this.requestServiceV2.requestTv({ theMovieDbId: s.id, requestAll: true, latestSeason: false, firstSeason: false, seasons: [] } as any));
        if (res.result) await this.customMedia.savePendingAutoDelete("tv", s.id, s.title);
      } catch {}
    }
    this.bulkBusy = false;
    this.bulkStatus = "";
    this.messageService.send(`Submitted ${total} franchise requests!`, "Ok");
  }

  openDetails(type: "movie" | "tv", id: number): void {
    this.router.navigate(["/details", type, id]);
  }

  syncToPlex(): void {
    const base = this.activeLabel || this.query || "Custom Collection";
    const colName = this.activeSaga && !/^All/i.test(this.activeSaga) ? `${base} - ${this.activeSaga}` : base;
    const titles = [...this.movies.map((m) => m.title), ...this.shows.map((s) => s.title)];
    this.plexSyncing = true;
    this.customMedia.syncPlexCollection(colName, titles).subscribe({
      next: (res) => {
        this.plexSyncing = false;
        this.messageService.send(`Synced ${res.matchedCount} Plex items to collection "${res.collectionName}"`, "Ok");
      },
      error: () => {
        this.plexSyncing = false;
        this.messageService.send("Failed to sync Plex collection", "Error");
      },
    });
  }
}
