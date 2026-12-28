#!/usr/bin/env bash
# One-time setup for ToDo due-date Web Push sending from GitHub Actions.
# Run in an administrator-authenticated Cloud Shell after reviewing the PR.
# Keyless WIF only: no service-account key, no billing change, no deployment.
# The dedicated account can read/write Firestore entities and send FCM
# messages in this project only, and only from todo-push.yml on main
# (schedule or manual dispatch).
set -euo pipefail
command -v gcloud >/dev/null
command -v jq >/dev/null
project=shinseikatsu-a8922
number=648692031563
repo=tyr-ui/newlife-app
repo_id=1474403092
owner_id=298743656
pool=github-todo-push
provider=github-main
sa=github-todo-push
role=todoPushSender
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
condition="assertion.repository_owner_id == '$owner_id' && assertion.repository_id == '$repo_id' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '$repo/.github/workflows/todo-push.yml@refs/heads/main' && (assertion.event_name == 'schedule' || assertion.event_name == 'workflow_dispatch')"
permissions='cloudmessaging.messages.create,datastore.entities.get,datastore.entities.list,datastore.entities.create,datastore.entities.delete'

actual_number="$(gcloud projects describe "$project" --format='value(projectNumber)')"
[[ "$actual_number" == "$number" ]] || { echo "Unexpected project number for $project; stop." >&2; exit 1; }
billing="$(gcloud billing projects describe "$project" --format='value(billingEnabled)')"
[[ "${billing,,}" == false ]] || { echo "Billing enabled or unknown for $project; stop." >&2; exit 1; }
printf 'Verified %s (%s), billing disabled.\n' "$project" "$number"
printf 'Create the keyless ToDo push sender identity for %s? Type SETUP: ' "$project"
read -r approval
[[ "$approval" == SETUP ]] || exit 1

for service in iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com firestore.googleapis.com fcm.googleapis.com; do
  gcloud services enable "$service" --project="$project" --quiet
done

email="$sa@$project.iam.gserviceaccount.com"
principal="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/$repo_id"

pools="$(gcloud iam workload-identity-pools list --location=global --project="$project" --format=json)"
if ! jq -e --arg p "/workloadIdentityPools/$pool" 'any(.[]; .name | endswith($p))' <<<"$pools" >/dev/null; then
  gcloud iam workload-identity-pools create "$pool" --location=global --project="$project" --display-name='GitHub ToDo push only' --quiet
fi
current_pool="$(gcloud iam workload-identity-pools describe "$pool" --location=global --project="$project" --format=json)"
jq -e '.state == "ACTIVE" and (.disabled != true)' <<<"$current_pool" >/dev/null

providers="$(gcloud iam workload-identity-pools providers list --workload-identity-pool="$pool" --location=global --project="$project" --format=json)"
jq -e --arg p "/providers/$provider" 'length == 0 or (length == 1 and (.[0].name | endswith($p)))' <<<"$providers" >/dev/null
if jq -e 'length == 0' <<<"$providers" >/dev/null; then
  gcloud iam workload-identity-pools providers create-oidc "$provider" --location=global --workload-identity-pool="$pool" --project="$project" --display-name='ToDo push schedule on main' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
fi
existing="$(gcloud iam workload-identity-pools providers describe "$provider" --workload-identity-pool="$pool" --location=global --project="$project" --format=json)"
jq -e --arg c "$condition" '.state == "ACTIVE" and (.disabled != true) and .attributeCondition == $c and .oidc.issuerUri == "https://token.actions.githubusercontent.com" and ((.oidc.allowedAudiences // []) | length == 0) and .attributeMapping == {"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}' <<<"$existing" >/dev/null

accounts="$(gcloud iam service-accounts list --project="$project" --format=json)"
if ! jq -e --arg e "$email" 'any(.[]; .email == $e)' <<<"$accounts" >/dev/null; then
  gcloud iam service-accounts create "$sa" --project="$project" --display-name='GitHub ToDo push only' --quiet
fi
account="$(gcloud iam service-accounts describe "$email" --project="$project" --format=json)"
jq -e '.disabled != true' <<<"$account" >/dev/null
keys="$(gcloud iam service-accounts keys list --iam-account="$email" --managed-by=user --project="$project" --format=json)"
jq -e 'length == 0' <<<"$keys" >/dev/null

# Custom role: send FCM + the Firestore entity operations the sender uses.
if ! gcloud iam roles describe "$role" --project="$project" >/dev/null 2>&1; then
  gcloud iam roles create "$role" --project="$project" --title='ToDo push sender' --description='Send FCM and read/write Firestore entities for ToDo due-date push' --permissions="$permissions" --stage=GA --quiet
fi
role_json="$(gcloud iam roles describe "$role" --project="$project" --format=json)"
jq -e --arg p "$permissions" '(.includedPermissions | sort) == ($p | split(",") | sort) and (.deleted != true)' <<<"$role_json" >/dev/null

project_policy="$(gcloud projects get-iam-policy "$project" --format=json)"
jq -e --arg member "serviceAccount:$email" --arg role "projects/$project/roles/$role" \
  'all(.bindings[] | select(any(.members[]; . == $member)); (.condition == null) and (.role == $role))' <<<"$project_policy" >/dev/null
account_policy="$(gcloud iam service-accounts get-iam-policy "$email" --project="$project" --format=json)"
jq -e --arg p "$principal" 'all(.bindings[]?; .role == "roles/iam.workloadIdentityUser" and .condition == null and all(.members[]; . == $p))' <<<"$account_policy" >/dev/null

gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$email" --role="projects/$project/roles/$role" --condition=None --quiet >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" --role=roles/iam.workloadIdentityUser --member="$principal" --condition=None --quiet >/dev/null
printf 'SETUP_OK: %s\n' "$project"
printf 'Next: generate the Web Push key pair in Firebase Console and set the GitHub Actions variable FIREBASE_VAPID_PUBLIC_KEY (see DEPLOYMENT.md).\n'
