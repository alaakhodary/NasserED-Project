# NasserED API contract

The front end calls these endpoints on the same domain, under `/api`. All calls are made from `scripts/auth-api.js`. The local mock (`scripts/auth-mock.js`) returns the same shapes.

- Requests and responses are JSON. Dates are ISO 8601 in UTC.
- The session is an HttpOnly cookie. The front end never reads or stores it.
- Fields that have no value are `null`, not missing.

## Errors

Every error uses this shape. The front end shows its own message for each `code`.

```json
{ "error": { "code": "CODE_INCORRECT", "attemptsLeft": 4 } }
```

| Code | HTTP | Extra fields | Meaning |
|---|---|---|---|
| `INVALID_EMAIL` | 422 | | The email is not valid |
| `CODE_INCORRECT` | 400 | `attemptsLeft` | Wrong code, attempts remain |
| `CODE_EXPIRED` | 410 | | The code is over 10 minutes old, was replaced, or does not exist |
| `CODE_LOCKED` | 429 | | 5 wrong attempts, the code is cancelled |
| `RATE_LIMITED` | 429 | `retryAfterSeconds` | Too many requests |
| `ACCOUNT_SUSPENDED` | 403 | | The account is suspended |
| `UNAUTHENTICATED` | 401 | | No valid session |
| `FORBIDDEN` | 403 | | Signed in, but not allowed |
| `NOT_FOUND` | 404 | | The item does not exist |
| `REQUEST_EXISTS` | 409 | | The member already has a pending request |
| `ALREADY_REVIEWED` | 409 | | The request was already approved or rejected |
| `VALIDATION_ERROR` | 422 | `fields`, e.g. `{ "jobTitle": "REQUIRED" }` | Missing or invalid fields |
| `SERVER_ERROR` | 500 | | Anything unexpected |

`NETWORK_ERROR` is created in the browser when the server cannot be reached. Any endpoint may return `RATE_LIMITED` or `SERVER_ERROR`. Every endpoint that needs a session may return `UNAUTHENTICATED` or `ACCOUNT_SUSPENDED`.

## Shared objects

### User

| Field | Type | Notes |
|---|---|---|
| `id` | string | |
| `email` | string | |
| `role` | `member`, `staff`, `admin` | Set by the server only. A guest is `user: null` |
| `fullName` | string or null | |
| `profileRole` | string or null | See the list below. Never grants access |
| `mobile` | string or null | |
| `emailNews` | boolean | |
| `workplaceType` | `listed`, `unlisted`, `none` or null | |
| `governorateId`, `hospitalId`, `departmentId` | string or null | IDs from `GET /api/locations` |
| `hospitalName`, `departmentName` | string or null | Typed by the user, only when `workplaceType` is `unlisted` |
| `workplaceCompleted` | boolean | `false` shows the "Where do you work?" step |
| `profileCompleted` | boolean | `false` shows the "Complete your profile" step |
| `staffAccess` | `{ "hospitalId", "departmentId" }` or null | The one department a staff user may open |

`profileRole` values: `emergency_specialist`, `board_fellowship_doctor`, `general_doctor`, `nurse`, `paramedic`, `medical_student`, `researcher`, `health_administration`, `community_member`, `other`.

### StaffRequest

| Field | Type | Notes |
|---|---|---|
| `id` | string | |
| `status` | `pending`, `approved`, `rejected` | |
| `governorateId`, `hospitalId`, `departmentId` | string | |
| `jobTitle` | string | |
| `staffRole` | `head_of_department`, `deputy`, `reviewer` | |
| `workEmail` | string or null | |
| `submittedAt` | date | |
| `reviewedAt` | date or null | |
| `rejectionReason` | string or null | Shown to the member when rejected |

## Sign-in endpoints

### `GET /api/auth/me`
- **Used by:** the header on every page, and the sign-in page
- **Response 200:** `{ "user": User }`, or `{ "user": null }` for a guest
- **Errors:** `ACCOUNT_SUSPENDED`

### `POST /api/auth/send-code`
- **Used by:** Email screen, and "Resend code"
- **Request:** `{ "email": "name@example.com" }`
- **Response 200:** `{ "resendAfterSeconds": 60, "expiresInSeconds": 600 }`
- **Errors:** `INVALID_EMAIL`, `RATE_LIMITED`
- Give the same response whether or not the email has an account. A new code cancels the previous one.

### `POST /api/auth/verify-code`
- **Used by:** Code screen
- **Request:** `{ "email": "name@example.com", "code": "123456" }`
- **Response 200:** `{ "user": User }`, and sets the session cookie. Creates a `member` if the email is new.
- **Errors:** `CODE_INCORRECT`, `CODE_EXPIRED`, `CODE_LOCKED`, `ACCOUNT_SUSPENDED`

### `POST /api/auth/sign-out`
- **Used by:** the header menu
- **Request:** no body
- **Response 204:** ends the session on the server and clears the cookie

### `GET /api/locations`
- **Used by:** "Where do you work?" screen, `account.html`, and the department list for admins on `Hand-Over.html`
- **Access:** public
- **Response 200:**

```json
{
  "governorates": [
    {
      "id": "gov-a",
      "name": "…",
      "hospitals": [
        { "id": "hosp-a1", "name": "…", "departments": [{ "id": "hosp-a1-ed", "name": "…" }] }
      ]
    }
  ]
}
```

### `PATCH /api/profile`
- **Used by:** "Where do you work?" and "Complete your profile" screens, and My profile in `account.html`
- **Access:** signed in
- **Request:** only the fields that change

| Screen | Fields sent |
|---|---|
| Where do you work? | `workplaceType`, `governorateId`, `hospitalId`, `departmentId`, `hospitalName`, `departmentName` |
| My profile | All of the fields above and below, except `privacyAccepted` |
| Complete your profile | `fullName`, `profileRole`, `mobile`, `emailNews`, `privacyAccepted` |

- **Response 200:** `{ "user": User, "staffAccessRemoved": false }`
- **Errors:** `VALIDATION_ERROR`
- `privacyAccepted` must be `true` the first time. Store when it was accepted.
- For `unlisted`, `governorateId` may be `null`.

## Staff access endpoints

### `GET /api/staff-requests/me`
- **Used by:** `account.html` (Staff access), and `Hand-Over.html` for members
- **Access:** signed in
- **Response 200:** `{ "request": StaffRequest }` with the latest request, or `{ "request": null }`
- If a user moved after an approval, their old approved request may be returned. The front end shows the request form when the role is `member`.

### `POST /api/staff-requests`
- **Used by:** `account.html` (Request staff access)
- **Access:** `member`
- **Request:** `governorateId`, `hospitalId`, `departmentId`, `jobTitle`, `staffRole`, `workEmail` (optional)
- **Response 201:** `{ "request": StaffRequest }`
- **Errors:** `FORBIDDEN`, `REQUEST_EXISTS`, `VALIDATION_ERROR`
- Also save the requested governorate, hospital and department in the user's profile, with `workplaceType` set to `listed`, so the two always agree.

### `GET /api/hand-over`
- **Used by:** `Hand-Over.html`
- **Access:** `staff` and `admin`
- **Query:** `hospitalId` and `departmentId`, used by admins only. For staff the server uses `staffAccess` and ignores the query.
- **Response 200:**

```json
{
  "hospitalId": "hosp-a1",
  "hospitalName": "…",
  "departmentId": "hosp-a1-ed",
  "departmentName": "…",
  "notice": { "title": "Future Work", "text": "…" },
  "items": []
}
```

- `notice` is plain text shown on the page, or `null`. The fields inside `items` will be agreed with the Hand Over report form, and the page does not show items yet.
- **Errors:** `UNAUTHENTICATED` for a guest, `FORBIDDEN` for a member, `NOT_FOUND` for an unknown department

## Admin endpoints

All need the `admin` role and return `FORBIDDEN` to anyone else. No screens are built for them yet.

| Endpoint | Request | Response | Errors |
|---|---|---|---|
| `GET /api/admin/staff-requests?status=pending&page=1` | | 200 `{ "items": [{ "request": StaffRequest, "user": User }], "page": 1, "totalPages": 1 }` | |
| `POST /api/admin/staff-requests/{id}/approve` | no body | 200 `{ "request": StaffRequest }`. The user becomes `staff` for that hospital and department | `NOT_FOUND`, `ALREADY_REVIEWED` |
| `POST /api/admin/staff-requests/{id}/reject` | `{ "rejectionReason": "…" }`, required | 200 `{ "request": StaffRequest }` | `NOT_FOUND`, `ALREADY_REVIEWED`, `VALIDATION_ERROR` |
| `POST /api/admin/users/{id}/suspend` | no body | 200 `{ "user": User }`. Ends all of the user's sessions | `NOT_FOUND` |
| `POST /api/admin/users/{id}/restore` | no body | 200 `{ "user": User }` | `NOT_FOUND` |

## Page address

The Hand Over page is `/Hand-Over.html`. If you want `/hand-over`, have the server serve that file at `/hand-over`. The front end already recognises both addresses.

## Backend must enforce

Front-end messages and the lock icon are not security.

- **Role checks on every request.** Read the role from the session and database each time, never from anything the browser sends.
- **No Hand Over data to guests or members.** Not in HTML, JSON, scripts or error messages. Staff get their own hospital and department only.
- **Only approval grants access.** `profileRole` never does. `PATCH /api/profile` must reject `role`, `staffAccess`, `email` and any other field not listed above.
- **Moving removes access.** If a staff user's hospital or department changes, set the role to `member` and `staffAccess` to `null` in the same operation, and return `staffAccessRemoved: true`. A new approval is then needed. If a member with a pending request moves, cancel that request.
- **Codes.** Random 6 digits, stored hashed, used once, expire after 10 minutes, cancelled after 5 wrong attempts.
- **Rate limits.** At least 60 seconds between codes for one email, plus hourly limits per email and per IP address, on both sending and verifying.
- **Session cookie.** `HttpOnly`, `Secure`, `SameSite=Lax`. Create a new session at sign-in and delete it on the server at sign-out.
- **Cross-site requests.** Accept changes only with `Content-Type: application/json` and a matching `Origin`.
- **Suspension.** Takes effect on the next request, not the next sign-in.
- **Caching.** Send `Cache-Control: no-store` with user and Hand Over responses.
- **Deployment.** Do not publish `scripts/auth-mock.js` or `scripts/sample-locations.js`, and set `API_MODE` to `"real"` in `scripts/auth-api.js`.
