use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::get_stack_height, sysvar::instructions::{load_current_index_checked, load_instruction_at_checked}};
use anchor_lang::Discriminator;
use anchor_lang::solana_program::program_pack::Pack;
use spl_token::state::Account as TokenState;

declare_id!("FuFpX7v7CzpKYrooK4rzbQ5dHd4BidMLbDQWAAoQBxMm");

#[program]
pub mod kavach {
    use super::*;
    pub fn init_shield(ctx: Context<InitShield>, guardian: Pubkey, max_out: u64, timelock_secs:i64) -> Result<()> {
        require!(guardian != ctx.accounts.owner.key() && guardian != Pubkey::default(), GuardError::Guardian);
        require!(timelock_secs > 0, GuardError::Locked);
        ctx.accounts.shield.set_inner(Shield { owner: ctx.accounts.owner.key(), guardian, max_out, before: 0, limit: 0, active: false, entries:Vec::new(), frozen:false, timelock_secs });
        Ok(())
    }

    pub fn guard_begin(ctx: Context<Guard>, limit: u64, token_limits: Vec<u64>) -> Result<()> {
        let ix = &ctx.accounts.instructions;
        require!(get_stack_height() == 1 && load_current_index_checked(ix)? == 0, GuardError::Order);
        let data = ix.try_borrow_data()?;
        let count = u16::from_le_bytes([data[0],data[1]]) as usize;
        drop(data);
        let last = load_instruction_at_checked(count.checked_sub(1).ok_or(GuardError::Order)?, ix)?;
        require!(count >= 2 && last.program_id == crate::ID && last.data == crate::instruction::GuardEnd::DISCRIMINATOR &&
            last.accounts.first().map(|a| a.pubkey) == Some(ctx.accounts.owner.key()), GuardError::GuardEndMissing);
        let shield = &mut ctx.accounts.shield;
        require!(token_limits.len() == ctx.remaining_accounts.len() && token_limits.len() <= 6, GuardError::Accounts);
        shield.entries.clear();
        for (info, max_out) in ctx.remaining_accounts.iter().zip(token_limits) {
            let token = protected_token(info, shield.owner)?;
            require!(!shield.entries.iter().any(|entry| entry.key == info.key()), GuardError::Accounts);
            shield.entries.push(GuardEntry {key:info.key(),before:token.amount,max_out});
        }
        shield.before = ctx.accounts.owner.lamports();
        shield.limit = limit.min(shield.max_out);
        shield.active = true;
        Ok(())
    }

    pub fn guard_end(ctx: Context<Guard>) -> Result<()> {
        let shield = &mut ctx.accounts.shield;
        require!(get_stack_height() == 1 && shield.active, GuardError::Order);
        require!(shield.entries.len()==ctx.remaining_accounts.len(), GuardError::Accounts);
        for (entry,info) in shield.entries.iter().zip(ctx.remaining_accounts) {
            require_keys_eq!(entry.key,info.key(),GuardError::Accounts);
            let token = protected_token(info,shield.owner)?;
            require!(token.delegate.is_none() && entry.before.saturating_sub(token.amount)<=entry.max_out,GuardError::KavachGuardTripped);
        }
        require!(ctx.accounts.owner.owner == &anchor_lang::system_program::ID &&
            shield.before.saturating_sub(ctx.accounts.owner.lamports()) <= shield.limit, GuardError::KavachGuardTripped);
        shield.active = false;
        shield.entries.clear();
        Ok(())
    }

    pub fn emergency_sweep(ctx: Context<Sweep>) -> Result<()> {
        let reserve = Rent::get()?.minimum_balance(0).max(1_000_000);
        let amount = ctx.accounts.owner.lamports().saturating_sub(reserve);
        require!(amount > 0, GuardError::Insufficient);
        anchor_lang::system_program::transfer(CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            anchor_lang::system_program::Transfer {
                from: ctx.accounts.owner.to_account_info(), to: ctx.accounts.vault.to_account_info(),
            }), amount)?;
        ctx.accounts.shield.frozen = true;
        emit!(SweepExecuted { owner: ctx.accounts.owner.key(), amount });
        Ok(())
    }

    pub fn request_withdraw(ctx: Context<RequestWithdraw>, id: u64, amount: u64, dest: Pubkey) -> Result<()> {
        require!(amount > 0 && dest != Pubkey::default(), GuardError::Insufficient);
        ctx.accounts.pending.set_inner(Pending {owner:ctx.accounts.owner.key(), id, amount, dest,
            unlock:Clock::get()?.unix_timestamp.checked_add(ctx.accounts.shield.timelock_secs).ok_or(GuardError::Order)?,
            approved:false});
        Ok(())
    }

    pub fn guardian_approve(ctx: Context<Approve>) -> Result<()> {
        ctx.accounts.pending.approved = true;
        Ok(())
    }

    pub fn execute_withdraw(ctx: Context<Execute>) -> Result<()> {
        let pending = &ctx.accounts.pending;
        require!(pending.approved || (!ctx.accounts.shield.frozen && Clock::get()?.unix_timestamp >= pending.unlock), GuardError::Locked);
        let owner = ctx.accounts.shield.owner;
        let signer: &[&[u8]] = &[b"vault", owner.as_ref(), &[ctx.bumps.vault]];
        anchor_lang::system_program::transfer(CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            anchor_lang::system_program::Transfer {from:ctx.accounts.vault.to_account_info(),to:ctx.accounts.dest.to_account_info()},
            &[signer]), pending.amount)
    }

    pub fn cancel_withdraw(_ctx: Context<Cancel>) -> Result<()> { Ok(()) }
    pub fn unfreeze(ctx: Context<Unfreeze>) -> Result<()> {
        ctx.accounts.shield.frozen = false;
        Ok(())
    }
}

#[event]
pub struct SweepExecuted { pub owner: Pubkey, pub amount: u64 }

fn protected_token(info: &AccountInfo, owner:Pubkey) -> Result<TokenState> {
    require_keys_eq!(*info.owner,spl_token::ID,GuardError::KavachGuardTripped);
    let token = TokenState::unpack(&info.try_borrow_data()?).map_err(|_|error!(GuardError::KavachGuardTripped))?;
    require_keys_eq!(token.owner,owner,GuardError::KavachGuardTripped);
    Ok(token)
}

#[derive(AnchorSerialize,AnchorDeserialize,Clone,InitSpace)]
pub struct GuardEntry {pub key:Pubkey, pub before:u64, pub max_out:u64}

#[account]
#[derive(InitSpace)]
pub struct Pending {pub owner:Pubkey, pub id:u64, pub amount:u64, pub dest:Pubkey, pub unlock:i64, pub approved:bool}

#[derive(Accounts)]
pub struct Sweep<'info> {
    #[account(mut)] pub owner:Signer<'info>,
    #[account(mut, has_one=owner, seeds=[b"shield",owner.key().as_ref()], bump)] pub shield:Account<'info,Shield>,
    #[account(mut, seeds=[b"vault",owner.key().as_ref()], bump)] pub vault:SystemAccount<'info>,
    pub system_program:Program<'info,System>,
}

#[derive(Accounts)]
#[instruction(id:u64)]
pub struct RequestWithdraw<'info> {
    #[account(mut)] pub owner:Signer<'info>,
    #[account(has_one=owner)] pub shield:Account<'info,Shield>,
    #[account(init,payer=owner,space=8+Pending::INIT_SPACE,seeds=[b"pending",owner.key().as_ref(),&id.to_le_bytes()],bump)]
    pub pending:Account<'info,Pending>,
    pub system_program:Program<'info,System>,
}

#[derive(Accounts)]
pub struct Approve<'info> {
    pub guardian:Signer<'info>,
    #[account(has_one=guardian)] pub shield:Account<'info,Shield>,
    #[account(mut,constraint=pending.owner==shield.owner)] pub pending:Account<'info,Pending>,
}

#[derive(Accounts)]
pub struct Execute<'info> {
    #[account(mut)] pub owner:Signer<'info>,
    #[account(has_one=owner)] pub shield:Account<'info,Shield>,
    #[account(mut,has_one=owner,has_one=dest,close=owner)] pub pending:Account<'info,Pending>,
    #[account(mut,seeds=[b"vault",owner.key().as_ref()],bump)] pub vault:SystemAccount<'info>,
    /// CHECK: Bound to the immutable destination by pending.has_one.
    #[account(mut)] pub dest:UncheckedAccount<'info>,
    pub system_program:Program<'info,System>,
}

#[derive(Accounts)]
pub struct Cancel<'info> {
    #[account(constraint=actor.key()==shield.owner || actor.key()==shield.guardian)] pub actor:Signer<'info>,
    pub shield:Account<'info,Shield>,
    /// CHECK: Account receiving the original owner's rent.
    #[account(mut,address=shield.owner)] pub owner:UncheckedAccount<'info>,
    #[account(mut,has_one=owner,close=owner)] pub pending:Account<'info,Pending>,
}

#[derive(Accounts)]
pub struct Unfreeze<'info> {
    pub guardian:Signer<'info>,
    #[account(mut,has_one=guardian)] pub shield:Account<'info,Shield>,
}

#[account]
#[derive(InitSpace)]
pub struct Shield {
    pub owner: Pubkey,
    pub guardian: Pubkey,
    pub max_out: u64,
    pub before: u64,
    pub limit: u64,
    pub active: bool,
    #[max_len(6)]
    pub entries: Vec<GuardEntry>,
    pub frozen: bool,
    pub timelock_secs:i64,
}

#[derive(Accounts)]
pub struct InitShield<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer=owner, space=8+Shield::INIT_SPACE, seeds=[b"shield",owner.key().as_ref()], bump)]
    pub shield: Account<'info, Shield>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Guard<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one=owner, seeds=[b"shield",owner.key().as_ref()], bump)]
    pub shield: Account<'info, Shield>,
    /// CHECK: Canonical instructions sysvar verified by address.
    #[account(address=anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: AccountInfo<'info>,
}

#[error_code]
pub enum GuardError {
    #[msg("Protected accounts differ from the initial snapshot")]
    Accounts,
    #[msg("Withdrawal requires guardian approval or an elapsed timelock")]
    Locked,
    #[msg("Invalid amount or destination")]
    Insufficient,
    #[msg("Guardian must be a separate wallet")]
    Guardian,
    #[msg("Guard instructions must execute at the transaction boundary")]
    Order,
    #[msg("Matching guard_end is missing")]
    GuardEndMissing,
    #[msg("Wallet ownership or SOL outflow exceeds the guard policy")]
    KavachGuardTripped,
}
