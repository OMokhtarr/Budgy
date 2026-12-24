import { IonApp, IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Redirect, Route } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { TxEditorProvider } from '@/core/contexts/TxEditorContext';
import { CloudProvider } from '@/core/cloud/CloudContext';
import { ProProvider } from '@/core/pro/ProContext';
import { LockProvider } from '@/core/lock/LockProvider';
import { accountsIcon, categoriesIcon, notesIcon, overviewIcon, transactionsIcon } from '@/shared/icons';

import AccountsPage from '@/features/accounts/AccountsPage';
import CategoriesPage from '@/features/categories/CategoriesPage';
import TransactionsPage from '@/features/transactions/TransactionsPage';
import NotesPage from '@/features/notes/NotesPage';
import OverviewPage from '@/features/overview/OverviewPage';
import SettingsPage from '@/features/settings/SettingsPage';
import ProfilePage from '@/features/profile/ProfilePage';
import DataPage from '@/features/data/DataPage';
import LinkedNumbersPage from '@/features/sms/LinkedNumbersPage';
import SmsReviewPage from '@/features/sms/SmsReviewPage';
import RecurringPage from '@/features/recurring/RecurringPage';
import CreditCardPage from '@/features/accounts/CreditCardPage';
import AutoRecurring from '@/features/recurring/AutoRecurring';
import PhoneReminders from '@/features/reminders/PhoneReminders';
import AppMenu, { MENU_CONTENT_ID } from '@/features/menu/AppMenu';
import { TourProvider } from '@/features/onboarding/TourProvider';
import type { OnboardingState } from '@/features/onboarding/onboardingStore';
import BackupReminder from '@/features/data/BackupReminder';
import UpdatePrompt from '@/features/update/UpdatePrompt';
import AutoScan from '@/features/sms/AutoScan';
import BackToExit from '@/features/navigation/BackToExit';
import NotesShortcut from '@/features/notes/NotesShortcut';

// No edge-swipe back between pages: back leaves a page on top of the tabs, or the app from a tab (BackToExit).
setupIonicReact({ mode: 'ios', swipeBackEnabled: false });

export default function App({ onboarding }: { onboarding: OnboardingState | null }) {
  const { t } = useTranslation();

  return (
    <IonApp>
      <LockProvider>
      <ProProvider>
      <CloudProvider>
      <IonReactRouter>
      {/* Inside the router: "Show me" navigates, and the editor asks for its tour. */}
      <TourProvider initial={onboarding}>
      <TxEditorProvider>
        <AppMenu />
        <div id={MENU_CONTENT_ID} className="ion-page">
        <IonTabs>
          <IonRouterOutlet>
            <Route exact path="/accounts" component={AccountsPage} />
            <Route exact path="/categories" component={CategoriesPage} />
            <Route exact path="/transactions" component={TransactionsPage} />
            <Route exact path="/notes" component={NotesPage} />
            <Route exact path="/overview" component={OverviewPage} />
            {/* Opened from the side menu */}
            <Route exact path="/settings" component={SettingsPage} />
            <Route exact path="/profile" component={ProfilePage} />
            <Route exact path="/data" component={DataPage} />
            <Route exact path="/sms" component={SmsReviewPage} />
            <Route exact path="/sms/links" component={LinkedNumbersPage} />
            <Route exact path="/recurring" component={RecurringPage} />
            <Route exact path="/cards/:id" component={CreditCardPage} />
            <Route exact path="/">
              <Redirect to="/categories" />
            </Route>
          </IonRouterOutlet>

          <IonTabBar slot="bottom">
            <IonTabButton tab="accounts" href="/accounts">
              <IonIcon icon={accountsIcon} />
              <IonLabel>{t('tabs.accounts')}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="categories" href="/categories">
              <IonIcon icon={categoriesIcon} />
              <IonLabel>{t('tabs.categories')}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="transactions" href="/transactions">
              <IonIcon icon={transactionsIcon} />
              <IonLabel>{t('tabs.transactions')}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="notes" href="/notes">
              <IonIcon icon={notesIcon} />
              <IonLabel>{t('tabs.notes')}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="overview" href="/overview">
              <IonIcon icon={overviewIcon} />
              <IonLabel>{t('tabs.overview')}</IonLabel>
            </IonTabButton>
          </IonTabBar>
        </IonTabs>
        </div>
        <BackupReminder />
        <UpdatePrompt />
        <AutoScan />
        <AutoRecurring />
        <PhoneReminders />
        <BackToExit />
        <NotesShortcut />
      </TxEditorProvider>
      </TourProvider>
      </IonReactRouter>
      </CloudProvider>
      </ProProvider>
      </LockProvider>
    </IonApp>
  );
}
