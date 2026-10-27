import unittest
from unittest.mock import AsyncMock, patch, MagicMock

from fastapi import HTTPException
from pydantic import ValidationError

from core.deps import require_kyc_for_amount
from services import fx, didit
from services.notify import _render_otp_email, _render_reset_email, _render_transfer_email
from routers import kyc
from routers.auth.models import EmailChangeIn
from routers.transfers.core import create_draft, confirm_transfer
from routers.transfers.models import TransferDraftIn, ConfirmTransferIn
from routers.wallet.p2p import wallet_p2p
from routers.wallet.models import P2PTransferIn


class FinancialSafetyTests(unittest.IsolatedAsyncioTestCase):
    def test_invalid_rates(self):
        for rate in ['NaN', 'Infinity', '0', '-1']:
            with self.assertRaises(ValueError):
                fx._validated_rate({'success': True, 'rate': {'market_rate': rate}}, 'rate')
        for data in [{'success': False, 'rate': {'market_rate': '2'}}, {'success': True, 'rate': {'market_rate': '2', 'is_stale': True}}]:
            with self.assertRaises(ValueError):
                fx._validated_rate(data, 'rate')

    async def test_no_static_fallback(self):
        with patch.object(fx, '_fxp_rate_eur', new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as error:
                await fx.rate_per_eur('XAF')
            self.assertEqual(error.exception.status_code, 503)

    def test_kyc_bounds(self):
        require_kyc_for_amount({'kyc_tier': 0}, 100)
        for user, amount in [({'kyc_tier': 0}, 101), ({'kyc_tier': 1, 'kyc_status': 'verified'}, 1001), ({'kyc_tier': 3, 'kyc_status': 'rejected'}, 101)]:
            with self.assertRaises(HTTPException):
                require_kyc_for_amount(user, amount)
        for amount in [float('nan'), float('inf'), -1, 0]:
            with self.assertRaises(HTTPException):
                require_kyc_for_amount({'kyc_tier': 3, 'kyc_status': 'verified'}, amount)

    async def test_p2p_fx_failure_before_debit(self):
        user = {'id': 'sender', 'kyc_tier': 0}
        with patch('routers.wallet.p2p.db') as db, patch('routers.wallet.p2p.fx.convert', new=AsyncMock(side_effect=HTTPException(503, 'FX'))):
            db.wallets.find_one = AsyncMock(return_value={'currency': 'XAF'})
            db.wallets.find_one_and_update = AsyncMock()
            with self.assertRaises(HTTPException):
                await wallet_p2p(P2PTransferIn(recipient_identifier='test', amount=100), user)
            db.wallets.find_one_and_update.assert_not_awaited()

    async def test_draft_converts_kyc_and_rejects_changed_quote(self):
        payload = TransferDraftIn(destination_country='CM', destination_currency='XAF', send_currency='XAF', send_amount=200, receive_amount=200, fx_rate=1, fee_percent=1, delivery_mode='cash', beneficiary={}, purpose='Test', source_of_funds='Test')
        with patch('routers.transfers.core.db') as db, patch('routers.transfers.core.fx.convert', new=AsyncMock(return_value=0.3)) as convert, patch('routers.transfers.core.fx.cross_rate', new=AsyncMock(return_value=1)):
            db.wallets.find_one = AsyncMock(return_value={'currency': 'XAF'})
            db.transfer_drafts.insert_one = AsyncMock()
            result = await create_draft(payload, {'id': 'sender', 'kyc_tier': 0})
            self.assertEqual(result['receive_amount'], 200)
            convert.assert_awaited_once_with(200, 'XAF', 'EUR')
            self.assertEqual(result['fx_rate'], 1)
        with patch('routers.transfers.core.db') as db, patch('routers.transfers.core.fx.convert', new=AsyncMock(return_value=1)), patch('routers.transfers.core.fx.cross_rate', new=AsyncMock(return_value=2)):
            db.wallets.find_one = AsyncMock(return_value={'currency': 'XAF'})
            db.transfer_drafts.insert_one = AsyncMock()
            with self.assertRaises(HTTPException) as error:
                await create_draft(payload, {'id': 'sender', 'kyc_tier': 0})
            self.assertEqual(error.exception.status_code, 409)
            db.transfer_drafts.insert_one.assert_not_awaited()

    async def test_confirm_retry_returns_existing_transfer(self):
        with patch('routers.transfers.core.db') as db, patch('routers.transfers.core.require_transaction_auth', new=AsyncMock()):
            db.transfers.find_one = AsyncMock(return_value={'id': 'transfer'})
            db.wallets.find_one_and_update = AsyncMock()
            result = await confirm_transfer(ConfirmTransferIn(draft_id='draft'), {'id': 'sender'})
            self.assertEqual(result['id'], 'transfer')
            db.wallets.find_one_and_update.assert_not_awaited()

    async def test_webhook_does_not_trust_supplied_approval(self):
        request = MagicMock()
        request.json = AsyncMock(return_value={'session_id': 'session', 'status': 'Approved'})
        with patch.object(kyc, 'db') as db, patch.object(didit, 'is_configured', return_value=True), patch.object(didit, 'get_session', new=AsyncMock(return_value={'provider': 'didit', 'status': 'Declined'})):
            db.kyc_sessions.find_one = AsyncMock(return_value={'id': 'session', 'user_id': 'user', 'provider': 'didit'})
            db.kyc_sessions.update_one = AsyncMock()
            db.users.update_one = AsyncMock()
            result = await kyc.kyc_tier2_webhook(request)
            self.assertEqual(result['status'], 'Declined')
            db.users.update_one.assert_not_awaited()

    def test_didit_completed_is_not_approved(self):
        self.assertTrue(didit.is_approved('Approved'))
        self.assertFalse(didit.is_approved('Completed'))

    def test_email_html_and_validation(self):
        name = '<img src=x onerror=alert(1)>'
        for html in [_render_otp_email('123456', name), _render_reset_email('https://sendbid.app/reset?x=1&y=2', name), _render_transfer_email('123456', 1, 'EUR', name)]:
            self.assertNotIn('<img', html)
            self.assertIn('name="viewport"', html)
        for email in ['bad', 'a@@example.com', 'a b@example.com']:
            with self.assertRaises(ValidationError):
                EmailChangeIn(new_email=email)


if __name__ == '__main__':
    unittest.main()
