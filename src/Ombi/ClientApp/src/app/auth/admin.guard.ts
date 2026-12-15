import { Injectable } from "@angular/core";
import { Router } from "@angular/router";

import { AuthService } from "./auth.service";

/** Allows a route only for users in the Admin role (the backend enforces the same). */
@Injectable()
export class AdminGuard {

    constructor(private auth: AuthService, private router: Router) { }

    public canActivate() {
        if (this.auth.loggedIn() && this.auth.hasRole("Admin")) {
            return true;
        }
        this.router.navigate(["discover"]);
        return false;
    }
}
