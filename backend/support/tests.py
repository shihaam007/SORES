from accounts.testing import RBACBase
from notifications.models import Notification

from .models import SupportTicket


class SupportTests(RBACBase):
    def open_ticket(self, user, **extra):
        self.as_(user)
        res = self.post("support/tickets", {"subject": "Cannot upload", "body": "The upload fails.", **extra})
        self.assertEqual(res.status_code, 201, res.data)
        return res.data

    def test_users_see_only_their_own_tickets(self):
        t = self.open_ticket(self.uni["a"]["student"])
        self.assertTrue(t["reference"].startswith("SR-"))
        self.assertEqual(t["institution"]["name"], "Uni A")
        self.as_(self.uni["b"]["student"])
        self.assertEqual(self.get(f"support/tickets/{t['id']}").status_code, 404)
        self.assertEqual(self.post(f"support/tickets/{t['id']}/reply", {"body": "hi"}).status_code, 404)
        self.assertEqual(self.get("support/tickets").data["count"], 0)

    def test_normal_users_cannot_set_urgent(self):
        self.as_(self.uni["a"]["student"])
        res = self.post("support/tickets", {"subject": "Help me", "body": "Please help", "priority": "urgent"})
        self.assertEqual(res.status_code, 400)

    def test_staff_reply_internal_note_and_notifications(self):
        s = self.uni["a"]["student"]
        t = self.open_ticket(s)
        self.as_(self.root)
        self.post(f"admin/support/tickets/{t['id']}/reply", {"body": "Checking logs", "internal": True})
        res = self.post(f"admin/support/tickets/{t['id']}/reply", {"body": "Fixed, please retry"})
        self.assertEqual(res.data["status"], "waiting_user")
        self.assertEqual(res.data["assigned_to"]["email"], self.root.email)
        self.assertEqual(Notification.objects.filter(recipient=s, kind="support").count(), 1)

        self.as_(s)
        mine = self.get(f"support/tickets/{t['id']}").data
        bodies = [m["body"] for m in mine["messages"]]
        self.assertEqual(bodies, ["The upload fails.", "Fixed, please retry"])  # qoraalka gudaha ma muuqdo
        self.assertEqual(mine["messages"][1]["author"]["full_name"], "SORES Support")
        self.assertIsNone(mine["assigned_to"])
        res = self.post(f"support/tickets/{t['id']}/reply", {"body": "Still broken"})
        self.assertEqual(res.data["status"], "open")
        self.assertEqual(self.post(f"support/tickets/{t['id']}/close").status_code, 200)
        self.assertEqual(self.post(f"support/tickets/{t['id']}/reply", {"body": "x"}).status_code, 400)

    def test_admin_side_is_super_admin_only(self):
        t = self.open_ticket(self.uni["a"]["student"])
        for user in (self.uni["a"]["admin"], self.uni["a"]["lecturer"], self.uni["a"]["student"]):
            self.as_(user)
            self.assertEqual(self.get("admin/support/tickets").status_code, 403)
            self.assertEqual(self.patch(f"admin/support/tickets/{t['id']}", {"status": "closed"}).status_code, 403)

    def test_assign_only_to_super_admins_and_filters(self):
        t = self.open_ticket(self.uni["a"]["student"])
        self.as_(self.root)
        bad = self.post(f"admin/support/tickets/{t['id']}/assign", {"assigned_to": str(self.uni["a"]["admin"].pk)})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.get("admin/support/tickets", unassigned="true").data["count"], 1)
        res = self.post(f"admin/support/tickets/{t['id']}/assign", {"assigned_to": str(self.root.pk)})
        self.assertEqual(res.data["status"], "in_progress")
        res = self.patch(f"admin/support/tickets/{t['id']}", {"status": "resolved", "priority": "urgent"})
        self.assertIsNotNone(res.data["resolved_at"])
        self.assertEqual(self.get("admin/support/summary").data["by_status"]["resolved"], 1)
        self.assertEqual(SupportTicket.objects.get().priority, "urgent")
