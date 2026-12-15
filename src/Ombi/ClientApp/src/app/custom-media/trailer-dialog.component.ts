import { CommonModule } from "@angular/common";
import { Component, Inject, OnInit } from "@angular/core";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { DomSanitizer, SafeResourceUrl } from "@angular/platform-browser";
import { CustomMediaService } from "./custom-media.service";

@Component({
  standalone: true,
  selector: "app-trailer-dialog",
  imports: [CommonModule, MatDialogModule],
  template: `
    <div class="ombi-trailer-modal">
      <div class="ombi-trailer-header">
        <div>
          <span class="ombi-trailer-title">{{ data.title }}</span>
          <span class="ombi-trailer-sub" *ngIf="trailerName">{{ trailerName }}</span>
        </div>
        <button class="ombi-icon-btn" (click)="dialogRef.close()" aria-label="Close">
          <i class="fas fa-times"></i>
        </button>
      </div>
      <div class="ombi-trailer-body">
        <div *ngIf="loading" class="ombi-trailer-state">Loading trailer...</div>
        <div *ngIf="!loading && !embedUrl" class="ombi-trailer-state">No YouTube trailer found for this title.</div>
        <iframe *ngIf="!loading && embedUrl" [src]="embedUrl" frameborder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen></iframe>
      </div>
    </div>
  `,
  styles: [`
    .ombi-trailer-modal { background: #0f171f; color: #fff; overflow: hidden; }
    .ombi-trailer-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid #35465c; background: #1a2634; }
    .ombi-trailer-title { font-size: 16px; font-weight: 600; }
    .ombi-trailer-sub { margin-left: 10px; font-size: 12px; color: rgba(255,255,255,.6); }
    .ombi-icon-btn { background: transparent; border: 1px solid #35465c; color: #fff; border-radius: 6px; width: 32px; height: 32px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .ombi-icon-btn:hover { border-color: #1DE9B6; color: #1DE9B6; }
    .ombi-trailer-body { position: relative; width: 100%; aspect-ratio: 16/9; background: #000; display: flex; align-items: center; justify-content: center; }
    .ombi-trailer-body iframe { width: 100%; height: 100%; }
    .ombi-trailer-state { color: rgba(255,255,255,.65); font-size: 14px; }
  `],
})
export class TrailerDialogComponent implements OnInit {
  loading = true;
  trailerName = "";
  embedUrl: SafeResourceUrl | null = null;

  constructor(
    public dialogRef: MatDialogRef<TrailerDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { mediaType: "movie" | "tv"; id: number; title: string },
    private customMedia: CustomMediaService,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    this.customMedia.getTrailer(this.data.mediaType, this.data.id).subscribe({
      next: (res) => {
        this.loading = false;
        if (res?.key) {
          this.trailerName = res.name || "";
          this.embedUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
            `https://www.youtube.com/embed/${res.key}?autoplay=1&rel=0`
          );
        }
      },
      error: () => (this.loading = false),
    });
  }
}
