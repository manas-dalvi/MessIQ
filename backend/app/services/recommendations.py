from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import FoodProduction, PreparationRecommendation
from app.schemas.recommendations import (
    RecommendationDishResult,
    RecommendationGenerateResponse,
)


def _quantize_2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _select_most_common_unit(obs_list: list) -> str:
    """Pick the most common unit in ``obs_list`` (tie-break by most recent)."""
    unit_counts = Counter(r.unit for r in obs_list)
    return max(
        unit_counts.keys(),
        key=lambda u: (
            unit_counts[u],
            next(i for i, r in enumerate(reversed(obs_list)) if r.unit == u),
        ),
    )


def _pick_compatible_unit_obs(obs_list: list) -> tuple[str, list] | None:
    """Return ``(selected_unit, compatible_obs)`` if >= 2 same-unit observations exist."""
    if len(obs_list) < 2:
        return None
    selected_unit = _select_most_common_unit(obs_list)
    compatible_obs = [r for r in obs_list if r.unit == selected_unit]
    if len(compatible_obs) < 2:
        return None
    return selected_unit, compatible_obs


def generate_session_recommendations(
    db: Session,
    *,
    session_obj: MealSession,
    buffer_percentage: Decimal,
    generated_by_id: int,
) -> RecommendationGenerateResponse:
    """Generate explainable, causal preparation recommendations for a meal session.

    Policy:
    - Attendance includes ``verified`` and ``pending`` records (excludes ``revoked``).
    - Expected attendance uses prior sessions of the same ``meal_type`` strictly
      before ``session_obj.session_date``, preferring same weekday/weekend parity
      when at least 2 comparable sessions exist.
    - Historical dish consumption requires >= 2 prior ``FoodProduction`` observations
      strictly before ``session_obj.session_date`` in a compatible unit.
    """
    scheduled_items = db.scalars(
        select(SessionMenuItem)
        .options(selectinload(SessionMenuItem.menu_item))
        .where(SessionMenuItem.session_id == session_obj.id)
        .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
    ).all()

    # Load prior meal sessions of the same meal_type strictly before target date
    prior_sessions = db.scalars(
        select(MealSession)
        .where(
            MealSession.meal_type == session_obj.meal_type,
            MealSession.session_date < session_obj.session_date,
        )
        .order_by(MealSession.session_date.desc())
    ).all()

    prior_session_ids = [s.id for s in prior_sessions]
    att_by_session: dict[int, int] = {}
    if prior_session_ids:
        att_rows = db.execute(
            select(AttendanceRecord.session_id, func.count(func.distinct(AttendanceRecord.student_id)))
            .where(
                AttendanceRecord.session_id.in_(prior_session_ids),
                AttendanceRecord.verification_status != "revoked",
            )
            .group_by(AttendanceRecord.session_id)
        ).all()
        att_by_session = {sid: int(cnt) for sid, cnt in att_rows}

    valid_prior_sessions = [s for s in prior_sessions if att_by_session.get(s.id, 0) > 0]
    target_weekday = session_obj.session_date.weekday()
    same_weekday_sessions = [s for s in valid_prior_sessions if s.session_date.weekday() == target_weekday]

    if len(same_weekday_sessions) >= 2:
        expected_sessions = same_weekday_sessions[:6]
        att_strategy = f"same-weekday ({len(expected_sessions)} prior {session_obj.meal_type} sessions)"
    else:
        expected_sessions = valid_prior_sessions[:7]
        att_strategy = f"meal-type fallback ({len(expected_sessions)} prior {session_obj.meal_type} sessions)"

    expected_attendance: Decimal | None = None
    if expected_sessions:
        att_sum = sum(att_by_session[s.id] for s in expected_sessions)
        expected_attendance = Decimal(att_sum) / Decimal(len(expected_sessions))

    results: list[RecommendationDishResult] = []
    generated_count = 0
    updated_count = 0
    insufficient_count = 0

    for smi in scheduled_items:
        dish: MenuItem = smi.menu_item
        if expected_attendance is None:
            insufficient_count += 1
            results.append(
                RecommendationDishResult(
                    session_menu_item_id=smi.id,
                    menu_item_id=dish.id,
                    menu_item_name=dish.name,
                    status="insufficient_history",
                    historical_basis=(
                        f"Insufficient historical attendance before {session_obj.session_date.isoformat()} "
                        f"for {session_obj.meal_type}."
                    ),
                )
            )
            continue

        # Load prior food production observations for this dish strictly before target date
        obs_rows = db.execute(
            select(
                FoodProduction.quantity_prepared,
                FoodProduction.leftover_quantity,
                FoodProduction.unit,
                MealSession.id.label("sess_id"),
                MealSession.session_date,
                MealSession.meal_type,
            )
            .join(SessionMenuItem, FoodProduction.session_menu_item_id == SessionMenuItem.id)
            .join(MealSession, SessionMenuItem.session_id == MealSession.id)
            .where(
                SessionMenuItem.menu_item_id == dish.id,
                MealSession.session_date < session_obj.session_date,
            )
            .order_by(MealSession.session_date.desc(), FoodProduction.id.desc())
        ).all()

        # Filter to observations whose session has valid attendance > 0
        obs_sess_ids = {r.sess_id for r in obs_rows}
        obs_att_map: dict[int, int] = {}
        if obs_sess_ids:
            obs_att_rows = db.execute(
                select(
                    AttendanceRecord.session_id,
                    func.count(func.distinct(AttendanceRecord.student_id)),
                )
                .where(
                    AttendanceRecord.session_id.in_(obs_sess_ids),
                    AttendanceRecord.verification_status != "revoked",
                )
                .group_by(AttendanceRecord.session_id)
            ).all()
            obs_att_map = {sid: int(cnt) for sid, cnt in obs_att_rows}

        valid_obs = [r for r in obs_rows if obs_att_map.get(r.sess_id, 0) > 0]
        if len(valid_obs) < 2:
            insufficient_count += 1
            results.append(
                RecommendationDishResult(
                    session_menu_item_id=smi.id,
                    menu_item_id=dish.id,
                    menu_item_name=dish.name,
                    status="insufficient_history",
                    historical_basis=(
                        f"Insufficient production history for '{dish.name}' before "
                        f"{session_obj.session_date.isoformat()} (found {len(valid_obs)}, need >= 2)."
                    ),
                )
            )
            continue

        # Prefer >= 2 compatible same-meal-type observations before cross-meal fallback
        same_meal_obs = [r for r in valid_obs if r.meal_type == session_obj.meal_type]
        same_meal_pick = _pick_compatible_unit_obs(same_meal_obs)
        if same_meal_pick is not None:
            selected_unit, compatible_obs = same_meal_pick
            history_scope = f"same-meal-type ({session_obj.meal_type})"
        else:
            cross_meal_pick = _pick_compatible_unit_obs(valid_obs)
            if cross_meal_pick is None:
                selected_unit = _select_most_common_unit(valid_obs)
                compatible_count = sum(1 for r in valid_obs if r.unit == selected_unit)
                insufficient_count += 1
                results.append(
                    RecommendationDishResult(
                        session_menu_item_id=smi.id,
                        menu_item_id=dish.id,
                        menu_item_name=dish.name,
                        status="insufficient_history",
                        historical_basis=(
                            f"Insufficient same-unit production history for '{dish.name}' in '{selected_unit}' "
                            f"before {session_obj.session_date.isoformat()} (found {compatible_count}, need >= 2)."
                        ),
                    )
                )
                continue
            selected_unit, compatible_obs = cross_meal_pick
            if len(same_meal_obs) < 2:
                history_scope = (
                    f"cross-meal fallback (only {len(same_meal_obs)} valid "
                    f"{session_obj.meal_type} observation(s))"
                )
            else:
                history_scope = (
                    f"cross-meal fallback (no >= 2 same-unit {session_obj.meal_type} "
                    f"observations among {len(same_meal_obs)} valid)"
                )

        per_att_values: list[Decimal] = []
        for r in compatible_obs:
            consumed = max(Decimal("0.00"), r.quantity_prepared - r.leftover_quantity)
            att = Decimal(obs_att_map[r.sess_id])
            per_att_values.append(consumed / att)

        avg_per_att = sum(per_att_values, Decimal("0")) / Decimal(len(per_att_values))
        multiplier = Decimal("1") + (buffer_percentage / Decimal("100"))
        rec_qty = _quantize_2(max(Decimal("0.00"), expected_attendance * avg_per_att * multiplier))

        basis = (
            f"Based on {len(compatible_obs)} prior '{selected_unit}' {history_scope} "
            f"observations of '{dish.name}' before {session_obj.session_date.isoformat()}: "
            f"avg_consumed_per_attendee={avg_per_att.quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)} "
            f"{selected_unit}, expected_attendance={expected_attendance.quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)} "
            f"via {att_strategy}, buffer={buffer_percentage}%."
        )

        existing_rec = db.scalar(
            select(PreparationRecommendation)
            .where(PreparationRecommendation.session_menu_item_id == smi.id)
            .order_by(PreparationRecommendation.id.desc())
        )
        now = datetime.now(timezone.utc)
        if existing_rec is not None:
            existing_rec.recommended_quantity = rec_qty
            existing_rec.unit = selected_unit
            existing_rec.buffer_percentage = buffer_percentage
            existing_rec.historical_basis = basis
            existing_rec.generated_at = now
            existing_rec.generated_by_id = generated_by_id
            db.flush()
            updated_count += 1
            status_label = "updated"
            rec_obj = existing_rec
        else:
            rec_obj = PreparationRecommendation(
                session_menu_item_id=smi.id,
                recommended_quantity=rec_qty,
                unit=selected_unit,
                buffer_percentage=buffer_percentage,
                historical_basis=basis,
                generated_at=now,
                generated_by_id=generated_by_id,
            )
            db.add(rec_obj)
            db.flush()
            generated_count += 1
            status_label = "generated"

        results.append(
            RecommendationDishResult(
                session_menu_item_id=smi.id,
                menu_item_id=dish.id,
                menu_item_name=dish.name,
                status=status_label,  # type: ignore[arg-type]
                recommendation_id=rec_obj.id,
                recommended_quantity=rec_obj.recommended_quantity,
                unit=rec_obj.unit,
                buffer_percentage=rec_obj.buffer_percentage,
                historical_basis=rec_obj.historical_basis,
            )
        )

    db.commit()
    return RecommendationGenerateResponse(
        session_id=session_obj.id,
        session_date=session_obj.session_date,
        meal_type=session_obj.meal_type,  # type: ignore[arg-type]
        generated_count=generated_count,
        updated_count=updated_count,
        insufficient_history_count=insufficient_count,
        items=results,
    )
