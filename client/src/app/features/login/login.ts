import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/auth.interceptor';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule],
  template: `
    <div class="wrap">
      <mat-card class="card">
        <div class="head">
          <mat-icon class="logo">account_tree</mat-icon>
          <h1>IdeaVerge BPM</h1>
          <p class="muted">Sign in to manage your organisation's processes</p>
        </div>
        <form [formGroup]="form" (ngSubmit)="submit()">
          <mat-form-field appearance="outline" class="full">
            <mat-label>Email</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="username" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="full">
            <mat-label>Password</mat-label>
            <input matInput type="password" formControlName="password" autocomplete="current-password" />
          </mat-form-field>
          @if (error()) {
            <div class="error">{{ error() }}</div>
          }
          <button mat-flat-button color="primary" class="full" type="submit" [disabled]="form.invalid || busy()">
            {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
          <div class="forgot">
            <a routerLink="/forgot-password">Forgot your password?</a>
          </div>
        </form>

        <div class="divider"><span>New to IdeaVerge BPM?</span></div>
        <div class="register-row">
          <a mat-stroked-button color="primary" class="register" routerLink="/signup">
            <mat-icon>add_business</mat-icon>
            Register your organisation
          </a>
        </div>
      </mat-card>
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: grid; place-items: center; background: linear-gradient(160deg, #e3f2fd, #f6f7f9 60%); padding: 16px; }
    .card { width: 100%; max-width: 400px; padding: 32px; }
    .head { text-align: center; margin-bottom: 20px; }
    .logo { font-size: 44px; width: 44px; height: 44px; color: #1565c0; }
    h1 { margin: 8px 0 4px; font-size: 22px; }
    p { margin: 0; }
    .full { width: 100%; }
    .error { color: #c62828; background: #ffebee; border-radius: 6px; padding: 10px 12px; margin-bottom: 14px; font-size: 13px; }
    button.full { height: 44px; }
    .forgot { text-align: center; margin-top: 16px; font-size: 13px; }
    .forgot a { color: #1565c0; text-decoration: none; }
    .forgot a:hover { text-decoration: underline; }
    .divider { display: flex; align-items: center; gap: 12px; margin: 22px 0 16px; color: #90a4ae; font-size: 12px; }
    .divider::before, .divider::after { content: ''; flex: 1; height: 1px; background: #e0e4e8; }
    /* Not full width: it is the secondary path off this page, and sized like
       the primary Sign in button it competed with it. The explanation that
       used to sit under it is on the registration page itself. */
    .register-row { display: flex; justify-content: center; }
    a.register { height: 36px; font-size: 13px; padding: 0 16px; }
    a.register mat-icon { font-size: 18px; width: 18px; height: 18px; margin-right: 4px; }
  `,
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  busy = signal(false);
  error = signal('');

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: (res) => {
        const organisation = res.user.organisation;
        // An organisation still under review (or turned down) has no app to show —
        // the guard would bounce them anyway, so go straight there.
        const pending = Boolean(organisation?.status) && organisation!.status !== 'approved';
        this.router.navigate([
          res.user.mustChangePassword ? '/change-password' : pending ? '/pending-approval' : '/',
        ]);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }
}
