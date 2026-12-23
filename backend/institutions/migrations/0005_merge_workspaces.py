# Joins the account-kinds and workspaces branches of 0004 and adds the "invited" membership status
# (institutions/workspaces.py). Choices only: no database change.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('institutions', '0004_institution_kind_membership_decided_at_and_more'),
        ('institutions', '0004_institution_kind_membership_department_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='membership',
            name='status',
            field=models.CharField(choices=[('pending', 'Waiting for approval'), ('active', 'Active'), ('rejected', 'Rejected'), ('invited', 'Invited'), ('removed', 'Removed')], default='active', max_length=10),
        ),
    ]
