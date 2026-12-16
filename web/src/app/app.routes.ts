import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './auth/auth.guards';
import { authText } from './auth/auth.lang';
import { sharedText } from './shared/shared.lang';
import { routinesText } from './routines/routines.lang';
import { profileCompleteGuard } from './users/profile-complete.guard';
import { usersText } from './users/users.lang';
import { weightsText } from './weights/weights.lang';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: weightsText.dashboardTitle,
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () =>
      import('./weights/weight-dashboard/weight-dashboard').then((m) => m.WeightDashboard),
  },
  {
    path: 'list',
    title: weightsText.listTitle,
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./weights/weight-list/weight-list').then((m) => m.WeightList),
  },
  {
    path: 'routine',
    title: routinesText.title,
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./routines/routine-page/routine-page').then((m) => m.RoutinePage),
  },
  {
    path: 'profile',
    title: usersText.profileTitle,
    canActivate: [authGuard],
    loadComponent: () => import('./users/user-profile/user-profile').then((m) => m.UserProfile),
  },
  {
    path: 'login',
    title: authText.loginTitle,
    canActivate: [guestGuard],
    loadComponent: () => import('./auth/auth-login/auth-login').then((m) => m.AuthLogin),
  },
  {
    path: 'register',
    title: authText.registerTitle,
    canActivate: [guestGuard],
    loadComponent: () => import('./auth/auth-register/auth-register').then((m) => m.AuthRegister),
  },
  {
    path: '**',
    title: sharedText.notFoundTitle,
    loadComponent: () => import('./shared/not-found/not-found').then((m) => m.NotFound),
  },
];
