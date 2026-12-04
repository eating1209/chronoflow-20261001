# Mobile App

React Native app built with Expo and packaged as a native Android APK. Set `EXPO_PUBLIC_API_URL` in `.env` to the API URL reachable by the device. Use the Beijing test endpoint for development and `https://chronocloud.top:18443` for release builds after the Hangzhou production endpoint is reachable. `EXPO_PUBLIC_AMAP_KEY` and `EXPO_PUBLIC_AMAP_SECURITY_CODE` configure the AMap JS picker.

```bash
npm install
npx expo start
```

Calendar reminders are scheduled as local device notifications for the next 45 days. The app refreshes that schedule after loading or changing cloud data.

## Source layout

- `src/api.ts` defines API calls and shared data types.
- `src/domain/` contains date, recurrence, and statistics calculations without UI dependencies.
- `src/hooks/` manages account data loading; `src/services/` handles device notification scheduling.
- `src/components/` contains reusable UI components and self-contained screens.
- `src/theme.ts` and `src/appStyles.ts` hold shared colors and app styles.
